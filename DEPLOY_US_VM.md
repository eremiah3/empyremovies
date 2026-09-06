# Deploy Server to Oracle Cloud Free US VM

This guide walks you through deploying your Express server to a **free Oracle Cloud VM in the US** so that Tubi, Pluto, and Videasy all work from a US IP address.

## Why This Works

Your server currently runs in Nigeria, and Tubi/Pluto/Crackle **geo-block non-US IPs**. By deploying the server to a free Oracle Cloud VM in the US (Ashburn), all API requests originate from a US IP — no proxy code needed.

---

## Step 1: Sign Up for Oracle Cloud Free Tier

1. Go to **https://signup.cloud.oracle.com**
2. Click **Start for free**
3. Fill in your details (requires a credit card for verification, but the free tier **never charges** if you stay within limits)
4. Choose your **Home Region** — this can be anywhere (e.g., South Africa or UK). The VM region is chosen separately in Step 2.

## Step 2: Create the Free VM in a US Region

1. Log in to the **Oracle Cloud Console**
2. In the top-right, click the **region selector** (globe icon)
3. Choose a **US region**:
   - **US East (Ashburn)** — recommended (closest to US CDNs)
   - **US West (Phoenix)**
4. Go to **Compute → Instances → Create Instance**
5. Configure:
   - **Name**: `etm-server`
   - **Image**: Ubuntu 22.04 (or 24.04)
   - **Shape**: Select **Ampere A1** (ARM) — this is the free tier
     - **OCPU count**: 4 (free tier allows up to 4)
     - **Memory**: 24 GB (free tier allows up to 24 GB)
   - **SSH key**: Upload your public key (or generate a new one and download the private key)
6. Click **Create**

## Step 3: Connect to the VM

```bash
# From your local machine (Windows PowerShell):
ssh -i C:\path\to\your\private_key ubuntu@<VM_PUBLIC_IP>
```

## Step 4: Install Node.js + PM2 on the VM

```bash
# Update packages
sudo apt update && sudo apt upgrade -y

# Install Node.js 20 (LTS)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verify
node --version  # should be v20.x
npm --version

# Install PM2 (process manager)
sudo npm install -g pm2

# Install FFmpeg (needed for Videasy capture)
sudo apt install -y ffmpeg

# Verify FFmpeg
ffmpeg -version
```

## Step 5: Deploy the Server Code

```bash
# Clone your repo (or use scp/rsync to copy the server folder)
git clone https://github.com/eremiah3/empyremovies.git
cd empyremovies/server

# Install dependencies
npm install

# Generate Prisma client
npx prisma generate

# Create .env file — copy your existing .env from your local machine
# Use nano to paste your .env contents:
nano .env
# (Paste your .env contents, save with Ctrl+O, exit with Ctrl+X)

# Build TypeScript
npm run build
```

## Step 6: Start the Server with PM2

```bash
# Start the server
pm2 start dist/index.js --name etm-server

# Save PM2 config so it restarts on reboot
pm2 save
pm2 startup
# (Run the command PM2 outputs — it will enable auto-start on boot)
```

## Step 7: Open Firewall Ports

Oracle Cloud has a **security list** that blocks ports by default:

1. In the Oracle Cloud Console, go to **Networking → Virtual Cloud Networks**
2. Click your VCN → **Security Lists** → **Default Security List**
3. Click **Add Ingress Rules**:
   - Source: `0.0.0.0/0`
   - IP Protocol: TCP
   - Destination Port: `4000` (your server port)
   - Description: `ETM API`
4. Also add port `80` and `443` if you plan to use Nginx (recommended)

## Step 8: (Recommended) Set Up Nginx Reverse Proxy

```bash
sudo apt install -y nginx

# Create Nginx config
sudo nano /etc/nginx/sites-available/etm

# Paste this config:
server {
    listen 80;
    server_name <VM_PUBLIC_IP>;

    location / {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
        proxy_read_timeout 300s;
    }
}

# Enable the site
sudo ln -s /etc/nginx/sites-available/etm /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
```

## Step 9: Update Frontend API Base URL

In your frontend `.env` file (local machine):

```env
VITE_API_BASE_URL=http://<VM_PUBLIC_IP>
```

Or if you set up Nginx on port 80:

```env
VITE_API_BASE_URL=http://<VM_PUBLIC_IP>
```

Then rebuild and redeploy the frontend (Firebase Hosting or wherever you host it).

## Step 10: Verify Everything Works

```bash
# From your local machine, test the API:
curl http://<VM_PUBLIC_IP>/api/stream/manifest/movie/603

# You should see a JSON response with a stream URL.
# Check the server logs for which source served it:
pm2 logs etm-server
# Look for:
#   [Stream] Movie 603 served from Tubi
#   [Stream] Movie 603 served from Pluto
#   [Stream] Movie 603 served from Videasy (fallback)
```

---

## Cost Summary

| Item | Cost |
|------|------|
| Oracle Cloud Free Tier VM (4 OCPU / 24GB ARM) | **$0/mo** |
| Nginx | Free |
| PM2 | Free |
| **Total** | **$0/mo** |

## Important Notes

1. **Free tier limits**: Oracle's free tier includes 4 ARM OCPUs + 24GB RAM total across all VMs. Don't create more than one VM or you'll exceed the limit.
2. **Always Free resources**: The VM must be in the "Always Free" tier — don't upgrade to "Pay As You Go" unless you want to be charged.
3. **Idle VM**: Oracle may reclaim idle VMs after 7 days of zero CPU usage. Your server will be actively serving requests, so this won't happen.
4. **Database**: Your Prisma database (DATABASE_URL) can stay where it is — the VM just needs network access to it. If your DB is on a local machine, you may need to expose it or use a cloud DB (e.g., Neon free tier, Supabase free tier).
5. **Firebase**: Your Firebase Admin credentials work from anywhere — no changes needed.
6. **CORS**: Your server already has CORS configured for `http://localhost:5173`. If your frontend is hosted elsewhere, add that origin to `CORS_ORIGINS` in `.env`.

---

## Troubleshooting

### "Tubi still falls back to Videasy"
- Check `pm2 logs etm-server` for `[Tubi] Search failed: 403` — this means the VM's IP is still blocked. Try a different US region (Phoenix instead of Ashburn).
- Verify the VM is actually in a US region (check the region selector in the console).

### "Server won't start"
- Check `pm2 logs etm-server` for errors
- Verify `.env` has all required variables (FLUTTERWAVE_SECRET_KEY, FIREBASE_PRIVATE_KEY, DATABASE_URL, JWT_SECRET, etc.)
- Run `node dist/index.js` directly to see the error output

### "Can't connect from browser"
- Verify the security list ingress rule for port 4000 (or 80 with Nginx)
- Check `curl http://<VM_PUBLIC_IP>/api/stream/manifest/movie/603` from your local machine
- If curl works but browser doesn't, check CORS settings