from pathlib import Path

PACKAGE_ROOT = Path(__file__).resolve().parents[1]


def test_gc_compose_stacks_define_frontend_and_proxy_services():
    prod = (PACKAGE_ROOT / "docker-compose.prod.yml").read_text(encoding="utf-8")
    dev = (PACKAGE_ROOT / "docker-compose.dev.yml").read_text(encoding="utf-8")
    default = (PACKAGE_ROOT / "docker-compose.yml").read_text(encoding="utf-8")

    for compose in (prod, dev, default):
        assert "proxy:" in compose
        assert "frontend:" in compose
        assert "src/III-Drone-GC/docker/proxy.Dockerfile" in compose
        assert "network_mode: host" in compose
        assert 'III_GC_PROXY_PORT: "${III_GC_PROXY_PORT:-8780}"' in compose
        assert "III_GC_PROXY_PUBLIC_URL" in compose

    assert "src/III-Drone-GC/frontend/Dockerfile" in prod
    assert "127.0.0.1:${III_GC_FRONTEND_PORT:-5173}:80" in prod
    assert "III_GC_PROXY_HOST: 127.0.0.1" in prod
    assert "npm run dev" in dev
    assert "${III_GC_FRONTEND_PORT:-5173}:5173" in dev
    for compose in (dev, default):
        assert "mirror:" in compose
        assert "iii-gc-companion --role mirror --runtime-host localhost" in compose
        assert "/workspace/.iii/operations/.mirror-state" in compose


def test_gc_container_definitions_do_not_install_ros_packages():
    forbidden = ("ros-", "rclpy", "mavsdk", "px4")
    offenders = []
    for path in [
        PACKAGE_ROOT / "docker" / "proxy.Dockerfile",
        PACKAGE_ROOT / "frontend" / "Dockerfile",
        PACKAGE_ROOT / "docker-compose.yml",
        PACKAGE_ROOT / "docker-compose.dev.yml",
        PACKAGE_ROOT / "docker-compose.prod.yml",
    ]:
        text = path.read_text(encoding="utf-8").lower()
        for token in forbidden:
            if token in text:
                offenders.append(f"{path.relative_to(PACKAGE_ROOT)} contains {token}")

    assert offenders == []


def test_gc_release_images_pin_exact_base_images_and_proxy_dependencies():
    proxy = (PACKAGE_ROOT / "docker" / "proxy.Dockerfile").read_text(encoding="utf-8")
    frontend = (PACKAGE_ROOT / "frontend" / "Dockerfile").read_text(encoding="utf-8")
    lock = (PACKAGE_ROOT / "docker" / "proxy-requirements.lock").read_text(
        encoding="utf-8"
    )

    assert proxy.startswith("FROM python:3.12.14-slim-trixie@sha256:")
    assert frontend.startswith("FROM node:22.20.0-alpine3.22@sha256:")
    assert "FROM nginx:1.27.5-alpine3.21@sha256:" in frontend
    assert "--requirement /app/proxy-requirements.lock" in proxy
    assert "--require-hashes" in proxy
    assert "--no-deps /app/III-Drone-Contracts /app/III-Drone-GC" in proxy
    pins = [line for line in lock.splitlines() if line and not line.startswith("#")]
    assert pins
    assert all("==" in line and "--hash=sha256:" in line for line in pins)
    assert all(not any(token in line for token in (">", "<", "~")) for line in pins)


def test_gc_frontend_server_answers_every_page_path_with_the_app():
    # Every operator page has its own URL; a reload or deep link to one must
    # get the app (history fallback), while a missing built asset stays a 404.
    frontend = (PACKAGE_ROOT / "frontend" / "Dockerfile").read_text(encoding="utf-8")
    nginx = (PACKAGE_ROOT / "frontend" / "nginx.conf").read_text(encoding="utf-8")

    assert (
        "COPY src/III-Drone-GC/frontend/nginx.conf /etc/nginx/conf.d/default.conf"
        in frontend
    )
    assert "root /usr/share/nginx/html;" in nginx
    assert "try_files $uri /index.html;" in nginx
    assert "try_files $uri =404;" in nginx


def _normalized_doc(name):
    return " ".join((PACKAGE_ROOT / "docs" / name).read_text(encoding="utf-8").split())


def test_gui_v2_docs_record_unrestricted_developer_access_decision():
    deployment = _normalized_doc("gui-v2-deployment.md")
    checklist = _normalized_doc("gui-v2-security-checklist.md")
    spec = _normalized_doc("gui-v2-spec.md")

    assert "no browser password, CLI token, receiver credential store, runtime API firewall policy" in deployment
    assert "deliberately unrestricted for rapid prototyping" in deployment
    for text in (checklist, spec):
        assert (
            "without application authentication, runtime tokens, firewall rules, or deployment credentials"
            in text
        )
        assert "remain enforced by the runtime command handlers" in text
    assert "single-session and TLS design described elsewhere in this spec is not implemented" in spec
