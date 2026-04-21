# Guía de deploy de LUVA Presupuestos en Ubuntu Server

Stack: FastAPI (Python 3.11) + MongoDB + React (buildeado con `yarn build`) + Nginx + systemd + Certbot (HTTPS).

> **Crítico:** la autenticación usa cookies con `SameSite=None; Secure=true`, así que **necesitás HTTPS** (Let's Encrypt) para que funcione el login en producción.

---

## 0. Requisitos previos

- Ubuntu Server 22.04 LTS o 24.04 LTS (mínimo 2 GB RAM; recomendado 4 GB).
- Un dominio o subdominio apuntando al servidor. Ej: `presupuestos.luva.ar` (más limpio que mezclarlo con tu WordPress/PHP de `luva.ar`).
- Acceso SSH como usuario con `sudo`.
- Puertos 80 y 443 abiertos en tu firewall/router.

---

## 1. Configuración inicial del servidor

```bash
# Actualizar el sistema
sudo apt update && sudo apt upgrade -y

# Zona horaria Argentina
sudo timedatectl set-timezone America/Argentina/Buenos_Aires

# Firewall básico
sudo apt install -y ufw
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable

# Crear usuario dedicado para la app (opcional pero recomendado)
sudo adduser --disabled-password --gecos "" luva
sudo usermod -aG sudo luva
```

Desde acá trabajamos como el usuario `luva` (`su - luva` o loguearte con ese usuario).

---

## 2. Instalar dependencias

### 2.1. Python 3.11+

```bash
sudo apt install -y python3 python3-venv python3-pip build-essential
python3 --version   # debería ser 3.11 o 3.12
```

### 2.2. Node.js 20 + Yarn

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g yarn
node -v && yarn -v
```

### 2.3. MongoDB 7.x

```bash
# Importar la key y el repo oficial
curl -fsSL https://www.mongodb.org/static/pgp/server-7.0.asc | \
  sudo gpg -o /usr/share/keyrings/mongodb-server-7.0.gpg --dearmor

echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-7.0.gpg ] \
  https://repo.mongodb.org/apt/ubuntu jammy/mongodb-org/7.0 multiverse" | \
  sudo tee /etc/apt/sources.list.d/mongodb-org-7.0.list

sudo apt update
sudo apt install -y mongodb-org
sudo systemctl enable --now mongod
sudo systemctl status mongod   # debe decir active (running)
```

> Si estás en Ubuntu 24.04 cambiá `jammy` por `jammy` igualmente (el paquete `jammy` funciona bien en 24.04 al momento de escribir esta guía). Si rompe, usá el repo de Mongo 8.0.

### 2.4. Nginx + Certbot

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
```

---

## 3. Traer el código al servidor

Opción A — clonar de GitHub:
```bash
sudo mkdir -p /opt/luva
sudo chown luva:luva /opt/luva
cd /opt/luva
git clone https://github.com/<tu-usuario>/<tu-repo>.git app
cd app
```

Opción B — copiar el .zip por SCP:
```bash
# Desde tu máquina local
scp luva.zip luva@<ip-servidor>:/opt/luva/

# En el servidor
cd /opt/luva && unzip luva.zip -d app && cd app
```

La estructura esperada es:
```
/opt/luva/app
├── backend/
├── frontend/
└── ...
```

---

## 4. Configurar variables de entorno

### 4.1. Backend (`/opt/luva/app/backend/.env`)

Editá el archivo con tus valores **de producción**. Crítico: `FRONTEND_URL` y `CORS_ORIGINS` tienen que apuntar a tu dominio final, y el `JWT_SECRET` tiene que ser largo y único.

```bash
# Generá un JWT_SECRET nuevo
python3 -c "import secrets; print(secrets.token_hex(64))"
```

Ejemplo de `backend/.env` en producción:

```
MONGO_URL="mongodb://localhost:27017"
DB_NAME="luva_quotes"
CORS_ORIGINS="https://presupuestos.luva.ar"
FRONTEND_URL="https://presupuestos.luva.ar"
JWT_SECRET="<pegá el hex de 128 chars generado arriba>"
ADMIN_EMAIL="admin@luva.ar"
ADMIN_PASSWORD="<una clave fuerte que vas a usar la primera vez>"
COMPANY_NAME="LUVA"
COMPANY_CUIT="20-35202356-7"
COMPANY_ADDRESS="Av. Roosevelt 5621"
COMPANY_PHONE="+54 9 11 6686-1309"
COMPANY_EMAIL="hablemos@luva.ar"
```

### 4.2. Frontend (`/opt/luva/app/frontend/.env`)

```
REACT_APP_BACKEND_URL=https://presupuestos.luva.ar
```

> Este valor se **incrusta en el build**; si lo cambiás después tenés que volver a buildear el frontend (paso 6).

---

## 5. Backend: virtualenv, dependencias y servicio systemd

### 5.1. Virtualenv e instalar dependencias

```bash
cd /opt/luva/app/backend
python3 -m venv venv
source venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt
# Instalar gunicorn para producción
pip install "gunicorn==21.2.0" "uvicorn[standard]==0.25.0"
deactivate
```

### 5.2. Probar a mano (opcional)

```bash
cd /opt/luva/app/backend
source venv/bin/activate
uvicorn server:app --host 127.0.0.1 --port 8001
# Ctrl+C para salir
```

Si ves `Seed admin creado: admin@luva.ar` y `Application startup complete`, está OK.

### 5.3. Servicio systemd

Creá `/etc/systemd/system/luva-backend.service`:

```ini
[Unit]
Description=LUVA Presupuestos Backend (FastAPI)
After=network.target mongod.service
Requires=mongod.service

[Service]
User=luva
Group=luva
WorkingDirectory=/opt/luva/app/backend
EnvironmentFile=/opt/luva/app/backend/.env
ExecStart=/opt/luva/app/backend/venv/bin/gunicorn server:app \
  --workers 2 \
  --worker-class uvicorn.workers.UvicornWorker \
  --bind 127.0.0.1:8001 \
  --access-logfile - \
  --error-logfile -
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Iniciarlo:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now luva-backend
sudo systemctl status luva-backend   # debe decir active (running)
sudo journalctl -u luva-backend -n 50 --no-pager   # ver logs
```

Probar que responde localmente:

```bash
curl http://127.0.0.1:8001/api/
# { "service": "luva-quotes", "status": "ok" }
```

---

## 6. Frontend: build estático

```bash
cd /opt/luva/app/frontend
yarn install
yarn build
```

Eso genera `/opt/luva/app/frontend/build/` con HTML, CSS y JS listos para servir con Nginx.

> **Truco de velocidad:** si el servidor es chico (2 GB RAM), el `yarn build` puede matar al proceso por OOM. Solución: crear un swap temporal o setear `NODE_OPTIONS="--max-old-space-size=2048"`.

---

## 7. Nginx como reverse proxy + servidor estático

Creá `/etc/nginx/sites-available/luva`:

```nginx
server {
    listen 80;
    server_name presupuestos.luva.ar;

    # Redirect-all-to-HTTPS lo hace Certbot automáticamente cuando lo corras.

    # Frontend estático
    root /opt/luva/app/frontend/build;
    index index.html;

    # API -> backend
    location /api/ {
        proxy_pass http://127.0.0.1:8001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }

    # Todo lo demás -> SPA (React router)
    location / {
        try_files $uri $uri/ /index.html;
    }

    # Archivos estáticos con cache largo
    location ~* \.(?:js|css|png|jpg|jpeg|gif|svg|ico|woff2?)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    client_max_body_size 20M;
}
```

Activar:

```bash
sudo ln -s /etc/nginx/sites-available/luva /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default   # opcional
sudo nginx -t
sudo systemctl reload nginx
```

---

## 8. DNS y HTTPS con Let's Encrypt

### 8.1. DNS

En tu proveedor de DNS de `luva.ar` creá un registro **A**:

```
presupuestos.luva.ar  →  <IP pública del servidor>
```

Esperá 2-5 minutos a que propague. Verificá con:

```bash
dig +short presupuestos.luva.ar
```

### 8.2. Certificado con Certbot

```bash
sudo certbot --nginx -d presupuestos.luva.ar \
  --redirect --agree-tos -m hablemos@luva.ar --no-eff-email
```

Certbot te modifica la config de Nginx para agregar el bloque `listen 443 ssl` + redirect de 80 → 443. Listo.

Renovación automática:
```bash
sudo systemctl status certbot.timer
# Ya viene habilitado. Test manual:
sudo certbot renew --dry-run
```

---

## 9. Primer acceso y seguridad

1. Abrí `https://presupuestos.luva.ar` en el navegador → deberías ver el login de LUVA.
2. Ingresá con el `ADMIN_EMAIL` / `ADMIN_PASSWORD` que pusiste en `backend/.env`.
3. Desde la app, andá a **Usuarios** y creá los usuarios del equipo.
4. **Importante — cambiá la clave del admin:** no hay feature de "cambiar contraseña" en la UI todavía (está en el backlog). Mientras tanto la única forma es:
   - Editar `ADMIN_PASSWORD` en `backend/.env`
   - `sudo systemctl restart luva-backend`
   - El `seed_admin` detecta el cambio y actualiza el hash en Mongo automáticamente.
5. Dejá `ADMIN_PASSWORD` **fuerte** en `.env` y protegé el archivo: `chmod 600 /opt/luva/app/backend/.env`.

---

## 10. Backup (MongoDB)

Creá `/opt/luva/backup.sh`:

```bash
#!/bin/bash
set -e
STAMP=$(date +%Y%m%d_%H%M)
DEST="/opt/luva/backups"
mkdir -p "$DEST"
mongodump --db luva_quotes --gzip --archive="$DEST/luva_$STAMP.archive.gz"
# Retener solo 14 días
find "$DEST" -name 'luva_*.archive.gz' -mtime +14 -delete
```

```bash
sudo chmod +x /opt/luva/backup.sh
sudo crontab -e
# Agregar:
0 3 * * * /opt/luva/backup.sh >> /var/log/luva-backup.log 2>&1
```

Restore (si algún día lo necesitás):
```bash
mongorestore --gzip --archive=/opt/luva/backups/luva_<fecha>.archive.gz --drop
```

---

## 11. Actualizaciones futuras

Cuando hagas cambios en el código y quieras subirlos al servidor:

```bash
cd /opt/luva/app
git pull                                          # si usás git

# Backend: actualizar deps si cambiaron + reiniciar
cd backend
source venv/bin/activate
pip install -r requirements.txt
deactivate
sudo systemctl restart luva-backend

# Frontend: rebuild
cd ../frontend
yarn install
yarn build
# Nginx sirve los archivos nuevos automáticamente (no hace falta reload)
```

---

## 12. Troubleshooting rápido

| Síntoma | Dónde mirar |
|---|---|
| Login no funciona (la app te saca al toque) | Verificá que estás entrando por **HTTPS**. Las cookies `SameSite=None` requieren `Secure=true`. En HTTP puro el browser las descarta. |
| 502 Bad Gateway | `sudo systemctl status luva-backend` y `sudo journalctl -u luva-backend -n 100`. El backend probablemente no arrancó (check `.env`, MongoDB corriendo). |
| Frontend carga pero las llamadas API fallan con CORS | `CORS_ORIGINS` y `FRONTEND_URL` en `backend/.env` tienen que coincidir EXACTO con `https://presupuestos.luva.ar`. Reiniciá backend después del cambio. |
| PDF no muestra el logo | Verificá que la URL del logo (en `frontend/src/lib/api.js`) sea accesible con CORS. Si no, subí el logo a `/opt/luva/app/frontend/public/` y cambiá `LUVA_LOGO` a `/logo.png`. |
| MongoDB no arranca | `sudo journalctl -u mongod -n 50`. Suele ser permisos en `/var/lib/mongodb`. |

---

## 13. Integrar con el link público en luva.ar (PHP)

El `/p/:token` queda accesible en `https://presupuestos.luva.ar/p/<token>`. Para que el cliente lo vea en un link de tu sitio PHP:

```php
<a href="https://presupuestos.luva.ar/p/<?php echo htmlspecialchars($token); ?>" target="_blank">
  Ver presupuesto
</a>
```

O embebido en un `<iframe>`:
```html
<iframe src="https://presupuestos.luva.ar/p/<?= $token ?>" width="100%" height="900" style="border:0"></iframe>
```

---

## Resumen de archivos críticos a proteger

```
/opt/luva/app/backend/.env          chmod 600
/opt/luva/app/frontend/.env         chmod 644
/etc/nginx/sites-available/luva     chmod 644
/etc/systemd/system/luva-backend.service
/opt/luva/backups/                  chmod 700
```

Y listo, con estos pasos tenés la app corriendo en producción sobre tu Ubuntu Server con dominio propio, HTTPS, auto-start y backups diarios.

---

# 🚀 Opción rápida A: instalador automático `setup.sh`

En vez de seguir los pasos 1-11 a mano, copiás el código al servidor y corrés un solo script.

```bash
# 1) Como root
sudo mkdir -p /opt/luva && sudo chown $USER:$USER /opt/luva
cd /opt/luva

# 2) Traé el código (git clone o scp del zip) a /opt/luva/app
git clone https://github.com/<usuario>/<repo>.git app
#   o:   scp luva.zip servidor:/opt/luva/ && unzip luva.zip -d /opt/luva/app

# 3) Ejecutá el script interactivo
sudo bash /opt/luva/app/setup.sh
```

El script te va a preguntar:
- Dominio (ej: `presupuestos.luva.ar`)
- Email y contraseña del admin inicial
- Datos de empresa (con los de LUVA como default)
- Si querés que corra Certbot al final

Y después hace TODO solo:
- Instala Python 3.11, Node 20, Yarn, MongoDB 7, Nginx, Certbot, UFW
- Crea usuario `luva`, arma virtualenv, instala deps, buildea el frontend
- Genera `.env` con un `JWT_SECRET` aleatorio seguro
- Crea el servicio systemd `luva-backend` (auto-start)
- Configura Nginx + firewall + backup diario por cron
- (Opcional) corre Certbot para HTTPS

Cuando termina te muestra la URL, estado de servicios y comandos útiles. Si algo rompe, podés correrlo de nuevo: es idempotente.

---

# 🐳 Opción rápida B: Docker Compose

Si preferís no tocar el sistema, tenés todo dockerizado: `backend` (FastAPI), `frontend` (Nginx + React buildeado) y `mongo` (7.0). Una sola red interna, MongoDB con volumen persistente, y el frontend expuesto al host en el puerto que elijas.

### Requisitos en el host

```bash
# Docker + Compose plugin
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
# cerrá y reabrí sesión (o `newgrp docker`)
docker --version && docker compose version
```

### Configuración

```bash
cd /opt/luva/app    # donde está el docker-compose.yml

# Copiá el ejemplo a .env y editalo
cp .env.docker.example .env
nano .env
```

Los valores críticos de `.env`:

```
FRONTEND_URL=https://presupuestos.luva.ar      # debe ser la URL pública real
FRONTEND_PORT=80                                # o 8080 si tenés otro proxy en el host
JWT_SECRET=<generá uno con: python3 -c 'import secrets; print(secrets.token_hex(64))'>
ADMIN_EMAIL=admin@luva.ar
ADMIN_PASSWORD=ClaveFuerte123!
```

### Arrancar

```bash
docker compose up -d --build

docker compose ps
# Deberías ver 3 contenedores: backend, frontend, mongo — todos "running/healthy"
```

### Logs

```bash
docker compose logs -f backend
docker compose logs -f frontend
docker compose logs -f mongo
```

### Parar / actualizar

```bash
docker compose down              # parar
docker compose pull && docker compose up -d --build   # actualizar
docker compose restart backend   # solo reiniciar backend
```

### HTTPS con Docker

Dos caminos:

**Camino 1 — Nginx/Caddy en el host** (recomendado si el server tiene otros sitios)
- Cambiá `FRONTEND_PORT=8080` en `.env` y reiniciá: `docker compose up -d`
- Configurá Nginx del host para proxy-pasar `https://presupuestos.luva.ar` → `http://127.0.0.1:8080`
- Corré Certbot en el host: `sudo certbot --nginx -d presupuestos.luva.ar`

**Camino 2 — Caddy en compose** (plug-and-play, TLS automático)

Agregá este servicio al `docker-compose.yml` y poné `FRONTEND_PORT` en algo que no sea 80/443:

```yaml
  caddy:
    image: caddy:2
    restart: always
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      - frontend
    networks:
      - luva_net
```

Y un `Caddyfile` al lado del compose:

```
presupuestos.luva.ar {
    reverse_proxy frontend:80
}
```

Caddy sacá el certificado de Let's Encrypt automáticamente al primer request.

### Backup de MongoDB en Docker

```bash
# Backup
docker exec luva-mongo-1 mongodump --db luva_quotes --gzip --archive \
  > /opt/luva/backups/luva_$(date +%Y%m%d).archive.gz

# Restore
docker exec -i luva-mongo-1 mongorestore --gzip --archive --drop \
  < /opt/luva/backups/luva_20260421.archive.gz
```

(Ajustá el nombre `luva-mongo-1` al que te muestre `docker compose ps`.)

Automatizá con cron:

```bash
sudo crontab -e
# Agregar:
0 3 * * * docker exec luva-mongo-1 mongodump --db luva_quotes --gzip --archive | gzip > /opt/luva/backups/luva_$(date +\%Y\%m\%d).archive.gz
```

### Cuándo elegir cada opción

| Usás… | Recomendado |
|---|---|
| Un server dedicado sólo para esta app, sin Docker previo | `setup.sh` (instalación nativa, menos capas) |
| Un server que ya tiene otras apps y querés aislamiento | `docker compose` |
| Querés migrar rápido entre servers o a un VPS nuevo | `docker compose` (tar + scp + up) |
| No querés ensuciar el host con Python/Node/Mongo | `docker compose` |

---

# 🌐 Opción rápida C: Nginx Proxy Manager + Docker

[Nginx Proxy Manager (NPM)](https://nginxproxymanager.com/) te da una UI web para armar proxies, sacar certificados Let's Encrypt con un clic y manejar múltiples dominios. Ideal si ya lo usás para otras apps o tenés varios sitios en el mismo host.

### 1) Levantar NPM (si todavía no lo tenés)

Creá un directorio aparte para NPM (NO dentro del proyecto de LUVA):

```bash
mkdir -p ~/npm && cd ~/npm
cat > docker-compose.yml <<'YAML'
services:
  npm:
    image: jc21/nginx-proxy-manager:latest
    restart: always
    ports:
      - "80:80"       # HTTP (cert challenge + redirect)
      - "443:443"     # HTTPS público
      - "81:81"       # Admin UI (poné un firewall!)
    volumes:
      - ./data:/data
      - ./letsencrypt:/etc/letsencrypt
    networks:
      - proxy_net

networks:
  proxy_net:
    name: proxy_net       # nombre fijo para compartir con otras apps
YAML

docker compose up -d
```

Primer login en NPM: `http://<ip-server>:81`
- Email: `admin@example.com`
- Password: `changeme`
(Te pide cambiarlos en el primer ingreso.)

### 2) Conectar LUVA a la red de NPM

Editá `/opt/luva/app/docker-compose.yml` para usar la red externa `proxy_net` y **no exponer el puerto al host** (NPM va a hablarle al contenedor por la red Docker):

```yaml
services:
  mongo:
    image: mongo:7
    restart: always
    volumes:
      - mongo_data:/data/db
    networks:
      - luva_net

  backend:
    build: ./backend
    restart: always
    depends_on: [mongo]
    environment:
      MONGO_URL: "mongodb://mongo:27017"
      DB_NAME: "${DB_NAME:-luva_quotes}"
      CORS_ORIGINS: "${FRONTEND_URL}"
      FRONTEND_URL: "${FRONTEND_URL}"
      JWT_SECRET: "${JWT_SECRET}"
      ADMIN_EMAIL: "${ADMIN_EMAIL}"
      ADMIN_PASSWORD: "${ADMIN_PASSWORD}"
      ADMIN_FORCE_PASSWORD_RESET: "${ADMIN_FORCE_PASSWORD_RESET:-false}"
      COMPANY_NAME: "${COMPANY_NAME:-LUVA}"
      COMPANY_CUIT: "${COMPANY_CUIT}"
      COMPANY_ADDRESS: "${COMPANY_ADDRESS}"
      COMPANY_PHONE: "${COMPANY_PHONE}"
      COMPANY_EMAIL: "${COMPANY_EMAIL}"
    networks:
      - luva_net

  frontend:
    build: ./frontend
    restart: always
    depends_on: [backend]
    # Sin "ports": NPM lo alcanza por el nombre del contenedor en proxy_net
    networks:
      - luva_net
      - proxy_net

networks:
  luva_net:
  proxy_net:
    external: true        # ← la red que creó NPM

volumes:
  mongo_data:
```

Levantalo:

```bash
cd /opt/luva/app
docker compose up -d --build
```

### 3) Crear el Proxy Host en NPM

En la UI de NPM (puerto 81):

1. **Hosts → Proxy Hosts → Add Proxy Host**
2. **Details**:
   - Domain Names: `presupuestos.luva.ar`
   - Scheme: `http`
   - Forward Hostname / IP: `<nombre-del-contenedor-frontend>`
     - En docker compose el nombre suele ser `<carpeta>_frontend_1` o `<carpeta>-frontend-1`. Averigualo con `docker ps`. Ejemplo: `app-frontend-1`.
   - Forward Port: `80`
   - ✅ Block Common Exploits
   - ✅ Websockets Support (por las dudas)
3. **SSL**:
   - SSL Certificate: Request a new SSL Certificate (Let's Encrypt)
   - ✅ Force SSL
   - ✅ HTTP/2 Support
   - ✅ HSTS Enabled
   - Email: `hablemos@luva.ar`
   - ✅ I agree to LE Terms
4. **Save**

NPM saca el cert en ~30 segundos y redirige `https://presupuestos.luva.ar` → tu contenedor frontend, que a su vez proxya `/api/*` → backend.

### 4) Verificación

```bash
# El cert se renueva solo. Podés ver los logs de NPM:
docker logs -f <nombre_npm_container>

# Test de la app:
curl -I https://presupuestos.luva.ar
# HTTP/2 200 → perfecto
```

### Tips con NPM

- **Si NPM queda en OTRO server** distinto al que corre LUVA: no podés referenciar por nombre de contenedor. En "Forward Hostname/IP" usás la IP privada del server de LUVA y en el compose de LUVA ponés `ports: ["8080:80"]` en el frontend (y abrís el puerto 8080 sólo para la IP del server de NPM en UFW).
- **Múltiples sitios en el mismo host**: repetís el paso 3 para cada dominio. NPM se banca docenas de proxy hosts sin problema.
- **Debug**: si el SSL falla, en la pestaña "Details" bajás "Custom Nginx Configuration" para meter directives específicas, o mirás `docker logs` del contenedor de NPM. Los 99% de fallos son DNS que todavía no propagó.

---

# 🔐 Cambio de contraseña del admin

El admin se crea **una sola vez** al primer arranque con las credenciales de `.env`. En reinicios posteriores, si la contraseña en `.env` no coincide con la de la DB, **no se pisa** — la que manda es la que tenés en la base.

Para cambiar la contraseña:

- **Desde la UI**: ingresás, clic en "Cambiar contraseña" (en la barra lateral, arriba de "Cerrar sesión"). Pedís contraseña actual + nueva dos veces. Listo.
- **Admin resetea a otro usuario**: entrás a **Usuarios**, clic en el ícono de llave al lado del usuario, asignás contraseña nueva. Le avisás al usuario para que la cambie en su próxima sesión.
- **Me olvidé la de admin (recovery de emergencia)**:
  1. Parás el servicio (`sudo systemctl stop luva-backend` o `docker compose stop backend`)
  2. Editás `.env`: poné `ADMIN_PASSWORD="nueva"` y `ADMIN_FORCE_PASSWORD_RESET=true`
  3. Arrancás el servicio → al iniciar detecta el flag y resetea la clave del admin en la DB
  4. Volvés a editar `.env`: sacás `ADMIN_FORCE_PASSWORD_RESET` o lo ponés en `false` (si queda en true, cada reboot pisa la clave otra vez)
  5. Reiniciás una última vez


