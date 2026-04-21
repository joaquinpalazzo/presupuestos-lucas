#!/usr/bin/env bash
# =============================================================================
# LUVA Presupuestos - Instalador automático para Ubuntu Server (22.04 / 24.04)
# =============================================================================
# Uso:
#   1. Copiá/cloná el código del proyecto en /opt/luva/app
#   2. sudo bash /opt/luva/app/setup.sh
#
# Este script es idempotente: podés correrlo de nuevo si algo falla.
# =============================================================================
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/luva/app}"
SERVICE_USER="${SERVICE_USER:-luva}"
SERVICE_NAME="luva-backend"

log() { printf "\n\033[1;34m[luva] %s\033[0m\n" "$*"; }
err() { printf "\n\033[1;31m[error] %s\033[0m\n" "$*" >&2; }

if [[ $EUID -ne 0 ]]; then
  err "Este script tiene que correr como root (sudo bash setup.sh)."
  exit 1
fi

if [[ ! -d "$APP_DIR/backend" || ! -d "$APP_DIR/frontend" ]]; then
  err "No encontré el código en $APP_DIR. Copiá el proyecto ahí primero."
  exit 1
fi

# -----------------------------------------------------------------------------
# 1. Prompts interactivos
# -----------------------------------------------------------------------------
log "Configuración inicial (ENTER para aceptar el valor entre corchetes)"

read -rp "Dominio público (ej: presupuestos.luva.ar): " DOMAIN
DOMAIN="${DOMAIN:-}"
if [[ -z "$DOMAIN" ]]; then err "El dominio es obligatorio."; exit 1; fi

read -rp "Email admin inicial [admin@luva.ar]: " ADMIN_EMAIL
ADMIN_EMAIL="${ADMIN_EMAIL:-admin@luva.ar}"

read -rsp "Contraseña admin inicial: " ADMIN_PASSWORD; echo
if [[ ${#ADMIN_PASSWORD} -lt 8 ]]; then
  err "La contraseña admin debe tener al menos 8 caracteres."
  exit 1
fi

read -rp "Nombre de empresa [LUVA]: " COMPANY_NAME;     COMPANY_NAME="${COMPANY_NAME:-LUVA}"
read -rp "CUIT [20-35202356-7]: "      COMPANY_CUIT;     COMPANY_CUIT="${COMPANY_CUIT:-20-35202356-7}"
read -rp "Dirección [Av. Roosevelt 5621]: " COMPANY_ADDRESS; COMPANY_ADDRESS="${COMPANY_ADDRESS:-Av. Roosevelt 5621}"
read -rp "Teléfono [+54 9 11 6686-1309]: "  COMPANY_PHONE;   COMPANY_PHONE="${COMPANY_PHONE:-+54 9 11 6686-1309}"
read -rp "Email empresa [hablemos@luva.ar]: " COMPANY_EMAIL; COMPANY_EMAIL="${COMPANY_EMAIL:-hablemos@luva.ar}"

read -rp "¿Querés que corra Certbot para HTTPS ahora? (requiere DNS ya apuntando) [y/N]: " RUN_CERTBOT
RUN_CERTBOT="${RUN_CERTBOT:-n}"

# -----------------------------------------------------------------------------
# 2. Paquetes del sistema
# -----------------------------------------------------------------------------
log "Actualizando sistema e instalando paquetes base…"
apt update -y
apt install -y curl gnupg lsb-release ca-certificates \
  python3 python3-venv python3-pip build-essential \
  nginx certbot python3-certbot-nginx ufw unzip

# Node 20 (si no está)
if ! command -v node >/dev/null || [[ "$(node -v)" != v20* && "$(node -v)" != v22* ]]; then
  log "Instalando Node.js 20…"
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt install -y nodejs
fi
npm install -g yarn --silent

# MongoDB 7
if ! command -v mongod >/dev/null; then
  log "Instalando MongoDB 7…"
  UBUNTU_CODENAME="$(lsb_release -cs)"
  # 24.04 (noble) aún no tiene repo propio de Mongo; el de jammy funciona bien.
  [[ "$UBUNTU_CODENAME" == "noble" ]] && UBUNTU_CODENAME="jammy"
  curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc \
    | gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor --yes
  echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] https://repo.mongodb.org/apt/ubuntu ${UBUNTU_CODENAME}/mongodb-org/7.0 multiverse" \
    > /etc/apt/sources.list.d/mongodb-org-7.0.list
  apt update -y
  apt install -y mongodb-org
fi
systemctl enable --now mongod

# -----------------------------------------------------------------------------
# 3. Usuario dedicado y permisos
# -----------------------------------------------------------------------------
if ! id -u "$SERVICE_USER" >/dev/null 2>&1; then
  log "Creando usuario $SERVICE_USER…"
  adduser --disabled-password --gecos "" "$SERVICE_USER"
fi
chown -R "$SERVICE_USER:$SERVICE_USER" "$APP_DIR"

# -----------------------------------------------------------------------------
# 4. .env del backend y frontend
# -----------------------------------------------------------------------------
log "Generando archivos .env…"
JWT_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(64))')"

cat > "$APP_DIR/backend/.env" <<EOF
MONGO_URL="mongodb://localhost:27017"
DB_NAME="luva_quotes"
CORS_ORIGINS="https://${DOMAIN}"
FRONTEND_URL="https://${DOMAIN}"
JWT_SECRET="${JWT_SECRET}"
ADMIN_EMAIL="${ADMIN_EMAIL}"
ADMIN_PASSWORD="${ADMIN_PASSWORD}"
COMPANY_NAME="${COMPANY_NAME}"
COMPANY_CUIT="${COMPANY_CUIT}"
COMPANY_ADDRESS="${COMPANY_ADDRESS}"
COMPANY_PHONE="${COMPANY_PHONE}"
COMPANY_EMAIL="${COMPANY_EMAIL}"
EOF
chmod 600 "$APP_DIR/backend/.env"
chown "$SERVICE_USER:$SERVICE_USER" "$APP_DIR/backend/.env"

cat > "$APP_DIR/frontend/.env" <<EOF
REACT_APP_BACKEND_URL=https://${DOMAIN}
EOF
chown "$SERVICE_USER:$SERVICE_USER" "$APP_DIR/frontend/.env"

# -----------------------------------------------------------------------------
# 5. Backend: venv + deps
# -----------------------------------------------------------------------------
log "Instalando dependencias del backend…"
sudo -u "$SERVICE_USER" bash -lc "
  cd '$APP_DIR/backend'
  python3 -m venv venv
  source venv/bin/activate
  pip install --upgrade pip
  pip install -r requirements.txt
  pip install 'gunicorn==21.2.0' 'uvicorn[standard]==0.25.0'
"

# -----------------------------------------------------------------------------
# 6. Frontend: build
# -----------------------------------------------------------------------------
log "Instalando dependencias y buildeando frontend (esto puede tardar)…"
sudo -u "$SERVICE_USER" bash -lc "
  cd '$APP_DIR/frontend'
  yarn install --frozen-lockfile
  NODE_OPTIONS='--max-old-space-size=2048' yarn build
"

# -----------------------------------------------------------------------------
# 7. Servicio systemd
# -----------------------------------------------------------------------------
log "Configurando servicio systemd…"
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=LUVA Presupuestos Backend (FastAPI)
After=network.target mongod.service
Requires=mongod.service

[Service]
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${APP_DIR}/backend
EnvironmentFile=${APP_DIR}/backend/.env
ExecStart=${APP_DIR}/backend/venv/bin/gunicorn server:app \\
  --workers 2 \\
  --worker-class uvicorn.workers.UvicornWorker \\
  --bind 127.0.0.1:8001 \\
  --access-logfile - \\
  --error-logfile -
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now "$SERVICE_NAME"
systemctl restart "$SERVICE_NAME"

# -----------------------------------------------------------------------------
# 8. Nginx
# -----------------------------------------------------------------------------
log "Configurando Nginx…"
cat > "/etc/nginx/sites-available/luva" <<EOF
server {
    listen 80;
    server_name ${DOMAIN};

    root ${APP_DIR}/frontend/build;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:8001;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
    }

    location / {
        try_files \$uri \$uri/ /index.html;
    }

    location ~* \.(?:js|css|png|jpg|jpeg|gif|svg|ico|woff2?)\$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    client_max_body_size 20M;
}
EOF
ln -sf /etc/nginx/sites-available/luva /etc/nginx/sites-enabled/luva
[[ -f /etc/nginx/sites-enabled/default ]] && rm /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

# -----------------------------------------------------------------------------
# 9. Firewall
# -----------------------------------------------------------------------------
log "Configurando firewall (UFW)…"
ufw allow OpenSSH >/dev/null || true
ufw allow 'Nginx Full' >/dev/null || true
yes | ufw enable >/dev/null || true

# -----------------------------------------------------------------------------
# 10. HTTPS con Certbot (opcional)
# -----------------------------------------------------------------------------
if [[ "$RUN_CERTBOT" =~ ^[yYsS]$ ]]; then
  log "Corriendo Certbot para ${DOMAIN}…"
  certbot --nginx -d "$DOMAIN" --redirect --agree-tos \
    -m "$COMPANY_EMAIL" --no-eff-email --non-interactive || {
    err "Certbot falló. Verificá que el DNS de ${DOMAIN} apunte a esta IP y ejecutá manualmente:"
    err "  sudo certbot --nginx -d ${DOMAIN}"
  }
fi

# -----------------------------------------------------------------------------
# 11. Backup diario
# -----------------------------------------------------------------------------
log "Configurando backup diario de MongoDB…"
cat > /opt/luva/backup.sh <<'EOF'
#!/bin/bash
set -e
STAMP=$(date +%Y%m%d_%H%M)
DEST="/opt/luva/backups"
mkdir -p "$DEST"
mongodump --db luva_quotes --gzip --archive="$DEST/luva_$STAMP.archive.gz"
find "$DEST" -name 'luva_*.archive.gz' -mtime +14 -delete
EOF
chmod +x /opt/luva/backup.sh
( crontab -l 2>/dev/null | grep -v 'luva/backup.sh'; echo "0 3 * * * /opt/luva/backup.sh >> /var/log/luva-backup.log 2>&1" ) | crontab -

# -----------------------------------------------------------------------------
# Listo
# -----------------------------------------------------------------------------
log "Instalación completa ✅"
echo
echo "  URL:           http${RUN_CERTBOT:+s}://${DOMAIN}"
echo "  Admin email:   ${ADMIN_EMAIL}"
echo "  Admin pass:    (la que ingresaste)"
echo "  Estado:        $(systemctl is-active ${SERVICE_NAME}) · mongod $(systemctl is-active mongod)"
echo
echo "  Logs backend:  sudo journalctl -u ${SERVICE_NAME} -f"
echo "  Logs Nginx:    sudo tail -f /var/log/nginx/access.log /var/log/nginx/error.log"
echo "  Restart:       sudo systemctl restart ${SERVICE_NAME}"
echo
if [[ ! "$RUN_CERTBOT" =~ ^[yYsS]$ ]]; then
  echo "  👉 Ahora configurá el DNS de ${DOMAIN} y corré:"
  echo "     sudo certbot --nginx -d ${DOMAIN}"
fi
