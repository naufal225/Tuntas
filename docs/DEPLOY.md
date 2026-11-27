# Deploy ke Ubuntu 24.04

Contoh: frontend di `tuntas.example.ac.id`, API di `api.tuntas.example.ac.id`, kode di `/var/www/tuntas`. File konfigurasi ada di `deploy/`.

## 1. Paket

```bash
sudo apt update
sudo apt install -y nginx postgresql postgresql-contrib supervisor unzip git \
  php8.3-fpm php8.3-cli php8.3-pgsql php8.3-gd php8.3-mbstring php8.3-xml php8.3-curl php8.3-intl php8.3-zip
curl -sS https://getcomposer.org/installer | php && sudo mv composer.phar /usr/local/bin/composer
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
```

## 2. Database

```bash
sudo -u postgres psql -c "CREATE USER tuntas WITH PASSWORD 'ganti-ini';"
sudo -u postgres psql -c "CREATE DATABASE tuntas OWNER tuntas;"
sudo -u postgres psql -d tuntas -c "CREATE EXTENSION IF NOT EXISTS pg_trgm;"   # butuh superuser sekali saja
```

## 3. Backend

```bash
cd /var/www/tuntas/backend
cp .env.example .env
# Ubah: APP_ENV=production, APP_DEBUG=false, APP_URL, FRONTEND_URL=https://tuntas.example.ac.id,
# DB_HOST=127.0.0.1, DB_PORT=5432, DB_PASSWORD, DEMO_MODE=false (untuk produksi), ANTHROPIC_API_KEY, TELEGRAM_*
composer install --no-dev --optimize-autoloader
php artisan key:generate
php artisan migrate --force
php artisan db:seed --force          # hanya untuk lingkungan demo
php artisan storage:link
php artisan optimize
sudo chown -R www-data:www-data storage bootstrap/cache
```

## 4. Frontend (statis)

```bash
cd /var/www/tuntas/frontend
echo "VITE_API_URL=https://api.tuntas.example.ac.id/api" > .env
echo "VITE_MAP_TILE_URL=https://tile.openstreetmap.org/{z}/{x}/{y}.png" >> .env
npm ci && npm run build               # hasil di dist/
```

## 5. Layanan

```bash
sudo cp deploy/php-fpm-tuntas.conf /etc/php/8.3/fpm/pool.d/tuntas.conf && sudo systemctl restart php8.3-fpm
sudo cp deploy/nginx.conf /etc/nginx/sites-available/tuntas && sudo ln -s /etc/nginx/sites-available/tuntas /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d tuntas.example.ac.id -d api.tuntas.example.ac.id
sudo cp deploy/supervisor-tuntas.conf /etc/supervisor/conf.d/tuntas.conf && sudo supervisorctl reread && sudo supervisorctl update
sudo crontab -u www-data deploy/crontab     # scheduler: eskalasi tiap menit, insight mingguan
```

## 6. Telegram (opsional)

Webhook (butuh HTTPS publik):

```bash
curl "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" \
  -d url=https://api.tuntas.example.ac.id/api/telegram/webhook \
  -d secret_token=$TELEGRAM_WEBHOOK_SECRET
```

Tanpa URL publik: aktifkan program `tuntas-telegram` di supervisor (`php artisan telegram:poll`).

## 7. Verifikasi

```bash
bash scripts/smoke.sh https://api.tuntas.example.ac.id/api
```

## Pembaruan

```bash
git pull && cd backend && composer install --no-dev -o && php artisan migrate --force && php artisan optimize
cd ../frontend && npm ci && npm run build && sudo supervisorctl restart tuntas-queue
```
