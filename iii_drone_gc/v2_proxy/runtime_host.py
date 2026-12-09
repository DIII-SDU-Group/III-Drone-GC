"""The runtime host the GUI acts on: this ground computer's stored host.

``iii host set <host>`` stores it (``~/.config/iii/host.json``,
``iii_drone_contracts.stored_host``); the launcher reads it at every start and
passes it to the proxy as ``III_GC_RUNTIME_HOST`` with its source, and
``iii host set|clear|provision`` restart a running GUI. The GUI offers that
host's Runtime API. With no stored host it offers the local runtime (the SIM
devcontainer on this computer) and says that no host is set; it never falls
back to a built-in aircraft name.
"""

from __future__ import annotations

import os
from typing import Mapping

from iii_drone_contracts.envelopes import ContractModel

SOURCE_STORED = "stored"
SOURCE_NONE = "none"
SOURCE_INVALID = "invalid"
LOCAL_HOST = "127.0.0.1"
DEFAULT_RUNTIME_API_PORT = 8765


class RuntimeHostState(ContractModel):
    """Which host the GUI acts on, where it came from, and what it offers."""

    host: str | None = None
    source: str = SOURCE_NONE
    file: str | None = None
    error: str | None = None
    # One line for the operator: the host and its source, or that none is set.
    description: str
    # The Runtime API the GUI offers for it (the local one without a host).
    endpoint_id: str | None = None
    base_url: str | None = None

    @classmethod
    def from_env(cls, environment: Mapping[str, str] | None = None) -> "RuntimeHostState":
        env = os.environ if environment is None else environment
        host = (env.get("III_GC_RUNTIME_HOST") or "").strip() or None
        source = (env.get("III_GC_RUNTIME_HOST_SOURCE") or "").strip() or (
            SOURCE_STORED if host else SOURCE_NONE
        )
        file = (env.get("III_GC_RUNTIME_HOST_FILE") or "").strip() or None
        error = (env.get("III_GC_RUNTIME_HOST_ERROR") or "").strip() or None
        port = int(env.get("III_RUNTIME_API_PORT") or DEFAULT_RUNTIME_API_PORT)
        return cls.build(host=host, source=source, file=file, error=error, port=port)

    @classmethod
    def build(
        cls,
        *,
        host: str | None,
        source: str,
        file: str | None = None,
        error: str | None = None,
        port: int = DEFAULT_RUNTIME_API_PORT,
    ) -> "RuntimeHostState":
        where = file or "~/.config/iii/host.json"
        if host and source == SOURCE_STORED:
            base_url = f"http://{host}:{port}"
            return cls(
                host=host,
                source=SOURCE_STORED,
                file=file,
                description=f"{host} (stored host, {where})",
                endpoint_id=f"stored:{base_url}",
                base_url=base_url,
            )
        base_url = f"http://{LOCAL_HOST}:{port}"
        if source == SOURCE_INVALID:
            return cls(
                source=SOURCE_INVALID,
                file=file,
                error=error,
                description=(
                    f"No usable host: {error or 'the stored host file cannot be used'}. "
                    "Run 'iii host set <host>' on this computer; until then only the local "
                    "runtime is offered."
                ),
                endpoint_id=f"local:{base_url}",
                base_url=base_url,
            )
        return cls(
            source=SOURCE_NONE,
            file=file,
            description=(
                f"No host is set (nothing stored in {where}): the local runtime on this "
                "computer is offered. Run 'iii host set <host>' to act on an aircraft."
            ),
            endpoint_id=f"local:{base_url}",
            base_url=base_url,
        )
