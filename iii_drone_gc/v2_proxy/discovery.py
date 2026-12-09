"""Runtime API discovery for the GUI v2 proxy."""

from __future__ import annotations

from datetime import datetime, timezone
from threading import Condition, Lock
from time import monotonic
from typing import Any, Callable, Protocol
from urllib.parse import urlparse

from pydantic import Field

from iii_drone_contracts.envelopes import ContractModel

from .runtime_host import SOURCE_STORED, RuntimeHostState


RUNTIME_API_SERVICE_TYPE = "_iii-runtime-api._tcp.local."


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class RuntimeEndpointSummary(ContractModel):
    endpoint_id: str
    source: str
    runtime_name: str
    base_url: str
    address: str
    port: int
    api_version: str | None = None
    profile: str | None = None
    runtime_id: str | None = None
    system_id: str | None = None
    reachable: bool | None = None
    last_seen_at: datetime = Field(default_factory=_utc_now)


class ManualEndpointRequest(ContractModel):
    base_url: str
    runtime_name: str | None = None


class DiscoveryProvider(Protocol):
    def scan(self, *, timeout_s: float = 1.0) -> list[RuntimeEndpointSummary]: ...


class StaticDiscoveryProvider:
    def __init__(self, endpoints: list[RuntimeEndpointSummary] | None = None):
        self.endpoints = endpoints or []

    def scan(self, *, timeout_s: float = 1.0) -> list[RuntimeEndpointSummary]:
        del timeout_s
        return list(self.endpoints)


def _interface_addresses() -> frozenset[str]:
    import ifaddr

    return frozenset(
        str(ip.ip)
        for adapter in ifaddr.get_adapters()
        for ip in adapter.ips
        if ip.is_IPv4
    )


class ZeroconfDiscoveryProvider:
    """Keep one mDNS browser running and answer scans from what it has seen.

    A fresh browser per scan misses answers: the aircraft responder multicasts
    a record at most once per second (RFC 6762 section 6), and the default
    first query asks for a unicast (QU) answer that the host's own mDNS daemon
    can receive instead of us. Scans one second apart therefore came back
    empty. A long-lived browser keeps the records cached until they expire or
    the aircraft withdraws them.
    """

    def __init__(
        self,
        allowed_host: str,
        service_type: str = RUNTIME_API_SERVICE_TYPE,
        interface_addresses: Callable[[], frozenset[str]] = _interface_addresses,
    ):
        # Only the stored host's Runtime API is taken: its mDNS server name
        # (an .local host) or one of its addresses (an IPv4 host).
        self.service_type = service_type
        self.allowed_host = allowed_host.rstrip(".").lower()
        self._interface_addresses = interface_addresses
        self._start_lock = Lock()
        self._changed = Condition()
        self._zeroconf: Any = None
        self._addresses: frozenset[str] | None = None
        self._endpoints: dict[str, RuntimeEndpointSummary] = {}

    def scan(self, *, timeout_s: float = 1.0) -> list[RuntimeEndpointSummary]:
        self._ensure_browsing(timeout_s=timeout_s)
        deadline = monotonic() + timeout_s
        with self._changed:
            while not self._endpoints:
                remaining = deadline - monotonic()
                if remaining <= 0:
                    break
                self._changed.wait(remaining)
            return list(self._endpoints.values())

    def close(self) -> None:
        with self._changed:
            zeroconf, self._zeroconf = self._zeroconf, None
            self._addresses = None
            self._endpoints.clear()
        if zeroconf is not None:
            zeroconf.close()

    def _ensure_browsing(self, *, timeout_s: float) -> None:
        with self._start_lock:
            self._start_browsing_if_needed(timeout_s=timeout_s)

    def _start_browsing_if_needed(self, *, timeout_s: float) -> None:
        # Zeroconf binds its sockets to the interfaces present at start-up, so
        # restart the browser when the ground computer joins another network.
        addresses = self._interface_addresses()
        with self._changed:
            if self._zeroconf is not None and addresses == self._addresses:
                return
        self.close()
        try:
            from zeroconf import (
                DNSQuestionType,
                ServiceBrowser,
                ServiceListener,
                Zeroconf,
            )
        except Exception as exc:
            raise RuntimeError(f"zeroconf discovery unavailable: {exc}") from exc

        provider = self
        resolve_timeout_ms = max(int(timeout_s * 1000), 1000)

        class _Listener(ServiceListener):
            def add_service(self, zeroconf: Any, service_type: str, name: str) -> None:
                info = zeroconf.get_service_info(
                    service_type,
                    name,
                    timeout=resolve_timeout_ms,
                    question_type=DNSQuestionType.QM,
                )
                endpoint = None
                if info is not None and provider.matches(info):
                    endpoint = _endpoint_from_service_info(name=name, info=info)
                provider._record(zeroconf, name, endpoint)

            def update_service(
                self, zeroconf: Any, service_type: str, name: str
            ) -> None:
                self.add_service(zeroconf, service_type, name)

            def remove_service(
                self, zeroconf: Any, service_type: str, name: str
            ) -> None:
                del service_type
                provider._record(zeroconf, name, None)

        zeroconf = Zeroconf()
        with self._changed:
            self._zeroconf = zeroconf
            self._addresses = addresses
        ServiceBrowser(
            zeroconf,
            self.service_type,
            _Listener(),
            question_type=DNSQuestionType.QM,
        )

    def matches(self, info: Any) -> bool:
        server = str(getattr(info, "server", "")).rstrip(".").lower()
        if server == self.allowed_host:
            return True
        addresses = info.parsed_addresses() if hasattr(info, "parsed_addresses") else []
        return self.allowed_host in {str(address).lower() for address in addresses}

    def _record(
        self, zeroconf: Any, name: str, endpoint: RuntimeEndpointSummary | None
    ) -> None:
        with self._changed:
            if zeroconf is not self._zeroconf:
                return
            if endpoint is None:
                self._endpoints.pop(name, None)
            else:
                self._endpoints[name] = endpoint
            self._changed.notify_all()


def default_provider(runtime_host: RuntimeHostState) -> DiscoveryProvider:
    """mDNS for the stored host only; nothing to browse for without one."""

    if runtime_host.source == SOURCE_STORED and runtime_host.host:
        return ZeroconfDiscoveryProvider(runtime_host.host)
    return StaticDiscoveryProvider([])


def host_endpoint(runtime_host: RuntimeHostState) -> RuntimeEndpointSummary | None:
    """The Runtime API the GUI offers for its host (the local one without a host)."""

    if not runtime_host.base_url or not runtime_host.endpoint_id:
        return None
    parsed = urlparse(runtime_host.base_url)
    stored = runtime_host.source == SOURCE_STORED
    return RuntimeEndpointSummary(
        endpoint_id=runtime_host.endpoint_id,
        source="stored" if stored else "local",
        runtime_name=(
            f"{runtime_host.host} (stored host)" if stored else "Local runtime (no host set)"
        ),
        base_url=runtime_host.base_url,
        address=parsed.hostname or "",
        port=parsed.port or 0,
        reachable=None,
    )


class RuntimeDiscoveryService:
    def __init__(
        self,
        provider: DiscoveryProvider | None = None,
        runtime_host: RuntimeHostState | None = None,
    ):
        # Without an explicit provider, mDNS looks for the stored host alone.
        self.runtime_host = runtime_host
        self.provider = provider or default_provider(runtime_host or RuntimeHostState.from_env())
        self._manual_endpoints: dict[str, RuntimeEndpointSummary] = {}
        self._last_discovered: dict[str, RuntimeEndpointSummary] = {}

    def list_runtimes(self, *, timeout_s: float = 1.0) -> list[RuntimeEndpointSummary]:
        discovered = {
            endpoint.endpoint_id: endpoint
            for endpoint in self.provider.scan(timeout_s=timeout_s)
        }
        offered = host_endpoint(self.runtime_host) if self.runtime_host is not None else None
        if offered is not None:
            discovered.setdefault(offered.endpoint_id, offered)
        self._last_discovered = discovered
        return sorted(
            _deduplicate_by_base_url(
                [*discovered.values(), *self._manual_endpoints.values()]
            ),
            key=lambda endpoint: (endpoint.runtime_name, endpoint.base_url),
        )

    def add_manual_endpoint(
        self, request: ManualEndpointRequest
    ) -> RuntimeEndpointSummary:
        endpoint = _manual_endpoint(request.base_url, runtime_name=request.runtime_name)
        self._manual_endpoints[endpoint.endpoint_id] = endpoint
        return endpoint

    def manual_endpoints(self) -> list[RuntimeEndpointSummary]:
        return list(self._manual_endpoints.values())

    def endpoint_by_id(
        self, endpoint_id: str, *, timeout_s: float = 1.0
    ) -> RuntimeEndpointSummary | None:
        if endpoint_id in self._manual_endpoints:
            return self._manual_endpoints[endpoint_id]
        if endpoint_id in self._last_discovered:
            return self._last_discovered[endpoint_id]
        for endpoint in self.list_runtimes(timeout_s=timeout_s):
            if endpoint.endpoint_id == endpoint_id:
                return endpoint
        return None


def _manual_endpoint(
    base_url: str, *, runtime_name: str | None = None
) -> RuntimeEndpointSummary:
    parsed = urlparse(base_url)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise ValueError("manual runtime endpoint must be an http(s) URL with a host")
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    normalized = f"{parsed.scheme}://{parsed.hostname}:{port}{parsed.path.rstrip('/')}"
    return RuntimeEndpointSummary(
        endpoint_id=f"manual:{normalized}",
        source="manual",
        runtime_name=runtime_name or parsed.hostname,
        base_url=normalized,
        address=parsed.hostname,
        port=port,
        reachable=None,
    )


def _deduplicate_by_base_url(
    endpoints: list[RuntimeEndpointSummary],
) -> list[RuntimeEndpointSummary]:
    preferred: dict[str, RuntimeEndpointSummary] = {}
    for endpoint in endpoints:
        existing = preferred.get(endpoint.base_url)
        if existing is None or _endpoint_preference(endpoint) > _endpoint_preference(
            existing
        ):
            preferred[endpoint.base_url] = endpoint
    return list(preferred.values())


def _endpoint_preference(endpoint: RuntimeEndpointSummary) -> tuple[int, int, datetime]:
    source_rank = 1 if endpoint.source == "mdns" else 0
    metadata_rank = sum(
        [
            endpoint.api_version is not None,
            endpoint.profile is not None,
            endpoint.reachable is not None,
        ]
    )
    return (source_rank, metadata_rank, endpoint.last_seen_at)


def _endpoint_from_service_info(*, name: str, info: Any) -> RuntimeEndpointSummary:
    properties = _decode_properties(getattr(info, "properties", {}) or {})
    addresses = []
    if hasattr(info, "parsed_addresses"):
        addresses = list(info.parsed_addresses())
    address = (
        addresses[0] if addresses else str(getattr(info, "server", "")).rstrip(".")
    )
    port = int(getattr(info, "port", 0))
    scheme = properties.get("scheme", "http")
    path = properties.get("path", "").rstrip("/")
    base_url = f"{scheme}://{address}:{port}{path}"
    runtime_name = (
        properties.get("runtime_name")
        or properties.get("name")
        or name.removesuffix(RUNTIME_API_SERVICE_TYPE).rstrip(".")
    )
    endpoint_id = properties.get("runtime_id") or f"mdns:{name}"
    return RuntimeEndpointSummary(
        endpoint_id=endpoint_id,
        source="mdns",
        runtime_name=runtime_name,
        base_url=base_url,
        address=address,
        port=port,
        api_version=properties.get("api_version"),
        profile=properties.get("profile"),
        runtime_id=properties.get("runtime_id"),
        system_id=properties.get("system_id"),
        reachable=True,
    )


def _decode_properties(properties: dict[Any, Any]) -> dict[str, str]:
    decoded: dict[str, str] = {}
    for key, value in properties.items():
        decoded_key = key.decode("utf-8") if isinstance(key, bytes) else str(key)
        decoded_value = (
            value.decode("utf-8") if isinstance(value, bytes) else str(value)
        )
        decoded[decoded_key] = decoded_value
    return decoded
