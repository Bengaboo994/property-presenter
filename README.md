# Property Presenter

## Deploy to Railway (free, 5 minutes)

1. Go to https://railway.app and sign up with GitHub
2. Click "New Project" → "Deploy from GitHub repo"
3. Upload this folder, or connect your GitHub repo
4. Railway auto-detects Node.js and deploys
5. You get a URL like: https://property-presenter-xxx.railway.app

## Or run locally to test first

```bash
npm install
npm start
```
Then open http://localhost:3000

## How it works

- You paste a property listing URL
- The server fetches the page and downloads all images server-side (no CORS issues)
- Images are embedded as base64 in the HTML output
- Works on any device including mobile
