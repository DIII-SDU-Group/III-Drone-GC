from types import SimpleNamespace

from fastapi.testclient import TestClient
import pytest

from iii_drone_gc.v2_proxy.app import GCProxySettings, create_app
from iii_drone_gc.v2_proxy.discovery import (
    ManualEndpointRequest,
    RuntimeDiscoveryService,
    RuntimeEndpointSummary,
    StaticDiscoveryProvider,
    _endpoint_from_service_info,
)


def _client(provider):
    return TestClient(
        create_app(
            settings=GCProxySettings(proxy_id="gc-test", proxy_name="GC Test Proxy"),
            discovery_service=RuntimeDiscoveryService(provider=provider),
        )
    )


def test_discovery_endpoint_exposes_minimal_runtime_identity_only():
    provider = StaticDiscoveryProvider(
        [
            RuntimeEndpointSummary(
                endpoint_id="runtime-1",
                source="mdns",
                runtime_name="Drone Runtime",
                base_url="http://10.0.0.2:8765",
                address="10.0.0.2",
                port=8765,
                api_version="v2alpha1",
                profile="sim",
                reachable=True,
            )
        ]
    )
    client = _client(provider)

    response = client.get("/runtime/discovery")

    assert response.status_code == 200
    payload = response.json()
    assert payload["runtimes"][0]["runtime_name"] == "Drone Runtime"
    assert payload["runtimes"][0]["base_url"] == "http://10.0.0.2:8765"
    assert payload["runtimes"][0]["api_version"] == "v2alpha1"
    assert payload["runtimes"][0]["profile"] == "sim"
    assert payload["runtimes"][0]["reachable"] is True
    forbidden = {"system", "vehicle", "mission", "operation", "logs", "health", "mode"}
    assert forbidden.isdisjoint(payload["runtimes"][0])


def test_manual_endpoint_fallback_is_registered_through_proxy_api():
    client = _client(StaticDiscoveryProvider([]))

    added = client.post(
        "/runtime/discovery/manual",
        json={
            "base_url": "http://runtime.local:8765/",
            "runtime_name": "Manual Runtime",
        },
    )
    listing = client.get("/runtime/discovery")
    invalid = client.post(
        "/runtime/discovery/manual", json={"base_url": "file:///tmp/runtime"}
    )

    assert added.status_code == 200
    assert added.json()["source"] == "manual"
    assert added.json()["runtime_name"] == "Manual Runtime"
    assert added.json()["base_url"] == "http://runtime.local:8765"
    assert listing.json()["runtimes"][0]["endpoint_id"] == added.json()["endpoint_id"]
    assert invalid.status_code == 400


def test_discovery_collapses_manual_alias_when_mdns_has_same_base_url():
    endpoint = RuntimeEndpointSummary(
        endpoint_id="iii-runtime",
        source="mdns",
        runtime_name="III Runtime",
        base_url="http://127.0.0.1:8765",
        address="127.0.0.1",
        port=8765,
        api_version="v2alpha1",
        profile="sim",
        reachable=True,
    )
    discovery = RuntimeDiscoveryService(provider=StaticDiscoveryProvider([endpoint]))
    discovery.add_manual_endpoint(
        ManualEndpointRequest(
            base_url="http://127.0.0.1:8765", runtime_name="local-sim"
        )
    )

    runtimes = discovery.list_runtimes()

    assert len(runtimes) == 1
    assert runtimes[0].endpoint_id == "iii-runtime"
    assert runtimes[0].runtime_name == "III Runtime"
    assert runtimes[0].source == "mdns"
    assert (
        discovery.endpoint_by_id("manual:http://127.0.0.1:8765").runtime_name
        == "local-sim"
    )


def test_fake_zeroconf_service_info_is_normalized_to_discovery_summary():
    info = SimpleNamespace(
        port=8765,
        properties={
            b"runtime_id": b"runtime-2",
            b"runtime_name": b"Real Runtime",
            b"api_version": b"v2alpha1",
            b"profile": b"real",
            b"path": b"/api",
        },
        parsed_addresses=lambda: ["192.168.1.20"],
    )

    endpoint = _endpoint_from_service_info(
        name="Real Runtime._iii-runtime-api._tcp.local.", info=info
    )

    assert endpoint.endpoint_id == "runtime-2"
    assert endpoint.source == "mdns"
    assert endpoint.runtime_name == "Real Runtime"
    assert endpoint.base_url == "http://192.168.1.20:8765/api"
    assert endpoint.api_version == "v2alpha1"
    assert endpoint.profile == "real"
    assert endpoint.reachable is True


class _FakeInfo:
    def __init__(self, server, runtime_id="aircraft"):
        self.server = server
        self.port = 8765
        self.properties = {b"runtime_id": runtime_id.encode(), b"profile": b"real"}

    def parsed_addresses(self):
        return ["192.168.1.50"]


@pytest.fixture
def fake_zeroconf(monkeypatch):
    """Patch zeroconf with fakes that record what the provider does."""
    import zeroconf

    state = SimpleNamespace(
        instances=[], browsers=[], question_types=[], services={}
    )

    class Zeroconf:
        def __init__(self):
            self.closed = False
            state.instances.append(self)

        def get_service_info(self, _service_type, name, **kwargs):
            state.question_types.append(kwargs.get("question_type"))
            return state.services.get(name)

        def close(self):
            self.closed = True

    class Browser:
        def __init__(self, zeroconf, service_type, listener, **kwargs):
            state.question_types.append(kwargs.get("question_type"))
            self.zeroconf = zeroconf
            self.service_type = service_type
            self.listener = listener
            state.browsers.append(self)
            for name in state.services:
                listener.add_service(zeroconf, service_type, name)

    class Listener:
        pass

    monkeypatch.setattr(zeroconf, "Zeroconf", Zeroconf)
    monkeypatch.setattr(zeroconf, "ServiceBrowser", Browser)
    monkeypatch.setattr(zeroconf, "ServiceListener", Listener)
    return state


def _provider(addresses=frozenset({"192.168.1.10"}), host="iii.local"):
    from iii_drone_gc.v2_proxy.discovery import ZeroconfDiscoveryProvider

    current = {"addresses": addresses}
    # `host` is this computer's stored host (iii host set).
    provider = ZeroconfDiscoveryProvider(
        host, interface_addresses=lambda: current["addresses"]
    )
    return provider, current


@pytest.mark.parametrize("hostname", ["unexpected.local.", ""])
def test_automatic_zeroconf_provider_rejects_non_aircraft_hostname(
    fake_zeroconf, hostname
):
    fake_zeroconf.services["rogue"] = _FakeInfo(hostname)
    provider, _ = _provider()

    assert provider.scan(timeout_s=0.01) == []


def test_an_ipv4_stored_host_matches_the_service_by_its_address(fake_zeroconf):
    fake_zeroconf.services["aircraft"] = _FakeInfo("iii.local.")
    provider, _ = _provider(host="192.168.1.50")
    assert [endpoint.endpoint_id for endpoint in provider.scan(timeout_s=0.01)] == ["aircraft"]
    other, _ = _provider(host="10.42.0.15")
    assert other.scan(timeout_s=0.01) == []


def test_the_gui_offers_its_stored_host_or_the_local_runtime_never_a_builtin_name():
    from iii_drone_gc.v2_proxy.discovery import (
        RuntimeDiscoveryService,
        StaticDiscoveryProvider,
        ZeroconfDiscoveryProvider,
        default_provider,
    )
    from iii_drone_gc.v2_proxy.runtime_host import RuntimeHostState

    stored = RuntimeHostState.from_env({
        "III_GC_RUNTIME_HOST": "10.42.0.15",
        "III_GC_RUNTIME_HOST_SOURCE": "stored",
        "III_GC_RUNTIME_HOST_FILE": "/home/op/.config/iii/host.json",
    })
    assert stored.description == "10.42.0.15 (stored host, /home/op/.config/iii/host.json)"
    service = RuntimeDiscoveryService(StaticDiscoveryProvider([]), runtime_host=stored)
    [offered] = service.list_runtimes(timeout_s=0.01)
    assert (offered.endpoint_id, offered.source, offered.base_url) == (
        "stored:http://10.42.0.15:8765", "stored", "http://10.42.0.15:8765"
    )
    assert service.endpoint_by_id("stored:http://10.42.0.15:8765") == offered
    provider = default_provider(stored)
    assert isinstance(provider, ZeroconfDiscoveryProvider)
    assert provider.allowed_host == "10.42.0.15"

    none = RuntimeHostState.from_env({"III_GC_RUNTIME_HOST_FILE": "/home/op/.config/iii/host.json"})
    assert none.host is None and none.source == "none"
    assert none.description.startswith("No host is set (nothing stored in /home/op/.config/iii/host.json)")
    [local] = RuntimeDiscoveryService(StaticDiscoveryProvider([]), runtime_host=none).list_runtimes()
    assert (local.source, local.base_url) == ("local", "http://127.0.0.1:8765")
    assert isinstance(default_provider(none), StaticDiscoveryProvider)

    invalid = RuntimeHostState.from_env({
        "III_GC_RUNTIME_HOST_SOURCE": "invalid",
        "III_GC_RUNTIME_HOST_ERROR": "the stored host file x is not valid JSON",
    })
    assert invalid.description.startswith("No usable host: the stored host file x is not valid JSON")


def test_automatic_zeroconf_provider_accepts_only_the_stored_host(fake_zeroconf):
    import zeroconf

    fake_zeroconf.services["aircraft"] = _FakeInfo("iii.local.")
    provider, _ = _provider()

    endpoints = provider.scan(timeout_s=0.01)

    assert [endpoint.endpoint_id for endpoint in endpoints] == ["aircraft"]
    # Unicast (QU) answers can be taken by a host mDNS daemon; browse and
    # resolve with multicast (QM) questions only.
    assert fake_zeroconf.question_types == [zeroconf.DNSQuestionType.QM] * 2


def test_zeroconf_provider_keeps_one_browser_across_scans(fake_zeroconf):
    fake_zeroconf.services["aircraft"] = _FakeInfo("iii.local.")
    provider, _ = _provider()

    first = provider.scan(timeout_s=0.01)
    # The aircraft responder rate-limits repeated multicast answers, so a
    # second scan must be served from the running browser, not a new one.
    second = provider.scan(timeout_s=0.01)

    assert [endpoint.endpoint_id for endpoint in first] == ["aircraft"]
    assert [endpoint.endpoint_id for endpoint in second] == ["aircraft"]
    assert len(fake_zeroconf.instances) == 1
    assert not fake_zeroconf.instances[0].closed


def test_zeroconf_provider_drops_withdrawn_runtime(fake_zeroconf):
    fake_zeroconf.services["aircraft"] = _FakeInfo("iii.local.")
    provider, _ = _provider()
    assert provider.scan(timeout_s=0.01)

    browser = fake_zeroconf.browsers[0]
    browser.listener.remove_service(
        browser.zeroconf, browser.service_type, "aircraft"
    )

    assert provider.scan(timeout_s=0.01) == []


def test_zeroconf_provider_waits_for_late_answer(fake_zeroconf):
    from threading import Timer

    provider, _ = _provider()
    assert provider.scan(timeout_s=0.01) == []
    browser = fake_zeroconf.browsers[0]
    fake_zeroconf.services["aircraft"] = _FakeInfo("iii.local.")
    Timer(
        0.05,
        browser.listener.add_service,
        args=(browser.zeroconf, browser.service_type, "aircraft"),
    ).start()

    endpoints = provider.scan(timeout_s=2.0)

    assert [endpoint.endpoint_id for endpoint in endpoints] == ["aircraft"]


def test_zeroconf_provider_restarts_browser_when_network_changes(fake_zeroconf):
    fake_zeroconf.services["aircraft"] = _FakeInfo("iii.local.")
    provider, current = _provider(frozenset({"127.0.0.1"}))
    provider.scan(timeout_s=0.01)
    old_browser = fake_zeroconf.browsers[0]

    current["addresses"] = frozenset({"127.0.0.1", "192.168.10.121"})
    endpoints = provider.scan(timeout_s=0.01)
    # Late callbacks from the closed browser must not touch the new cache.
    old_browser.listener.remove_service(
        old_browser.zeroconf, old_browser.service_type, "aircraft"
    )

    assert len(fake_zeroconf.instances) == 2
    assert fake_zeroconf.instances[0].closed
    assert not fake_zeroconf.instances[1].closed
    assert [endpoint.endpoint_id for endpoint in endpoints] == ["aircraft"]
    assert [e.endpoint_id for e in provider.scan(timeout_s=0.01)] == ["aircraft"]
