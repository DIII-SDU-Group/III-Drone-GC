"""Aircraft clock synchronization requested from the ground computer.

The onboard computer has no trusted real-time clock. On an aircraft profile the
runtime API refuses arming and mission activation until chrony on the aircraft
is synchronized with a small residual offset (it reports this on
``GET /clock/status``). When an aircraft appears with an unsettled clock,
ground control asks the III CLI, once per appearance, to bring the aircraft
clock into sync:

    iii host clock sync --host <host> --confirm --non-interactive --json

The host is the one this companion observes: the ground computer's stored host
(``iii host set``), named explicitly so that the command acts on the same
aircraft. The CLI reads its profile from the aircraft's Runtime API, which
reports the profile provisioned on it, and settles only real and opti_track
aircraft.

The command runs on the ground computer, exits 0 once the aircraft reports a
settled clock and non-zero otherwise, and must refuse while the aircraft is
armed or airborne. Simulation and HIL never ask for it.
"""

from __future__ import annotations

import subprocess
from typing import Any, Callable

AIRCRAFT_CLOCK_PROFILES = frozenset({"real", "opti_track"})
CLOCK_SYNC_TIMEOUT_SECONDS = 45


def aircraft_clock_sync_command(profile: str, *, host: str) -> list[str]:
    """The sync command for an aircraft observed with ``profile``.

    The profile only decides whether a sync applies; the CLI takes it from the
    aircraft itself (the profile provisioned on it).
    """
    if profile not in AIRCRAFT_CLOCK_PROFILES:
        raise ValueError(f"aircraft clock synchronization does not apply to profile {profile!r}")
    return [
        "iii",
        "host",
        "clock",
        "sync",
        "--host",
        host,
        "--confirm",
        "--non-interactive",
        "--json",
    ]


def run_aircraft_clock_sync(
    profile: str,
    *,
    host: str,
    runner: Callable[..., Any] = subprocess.run,
    **runner_options: Any,
) -> tuple[str, int | None]:
    """Run the sync command; return its outcome and exit code."""
    try:
        completed = runner(
            aircraft_clock_sync_command(profile, host=host),
            check=False,
            text=True,
            timeout=CLOCK_SYNC_TIMEOUT_SECONDS,
            **runner_options,
        )
    except FileNotFoundError:
        return "sync-unavailable", None
    except subprocess.TimeoutExpired:
        return "sync-timed-out", None
    returncode = completed.returncode
    if returncode == 0:
        return "synchronized", returncode
    output = f"{completed.stdout or ''}\n{completed.stderr or ''}"
    # An III CLI without the command answers with a usage error.
    if returncode in {2, 64} and "invalid choice" in output:
        return "sync-unavailable", returncode
    return "sync-rejected", returncode
