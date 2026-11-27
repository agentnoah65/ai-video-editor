# AI Video Editor

A plain static website — `index.html` + `styles.css` + `app.js`, **no build step**.
CapCut-style desktop video editor: video lagao, words mein apna edit likho (Roman Urdu ya English), AI plan banao, aur edit request bhejo. Requests browser ke `localStorage` mein save hoti hain aur stage tracker ke sath "Edited Videos" mein dikhti hain.

> Note: Video sirf aap ke apne computer par preview hoti hai — kuch upload nahi hota. Asal editing peeche tayyar hoti hai, browser mein render nahi hoti (site par "Kaam Kese Hota Hai" section mein ye wazeh likha hai).

## Files

| File | Kaam |
|---|---|
| `index.html` | Page structure (editor, plan, effects, steps, edited videos) |
| `styles.css` | CapCut-style dark desktop theme |
| `app.js` | Video preview, plan generator (keyword based), localStorage requests |
| `vercel.json` | Static deploy config for Vercel |

## GitHub par push karna

```bash
cd ai-video-editor-web
git init
git add .
git commit -m "AI Video Editor — static site"
git branch -M main
git remote add origin https://github.com/<your-username>/ai-video-editor.git
git push -u origin main
```

(Pehle GitHub par ek khaali repo `ai-video-editor` bana lena — README/license wahan se add mat karna, wo yahan pehle se hai.)

## Vercel par deploy karna

1. [vercel.com](https://vercel.com) par GitHub account se sign in karo.
2. **Add New → Project** → apna `ai-video-editor` repo select karke **Import**.
3. Settings bilkul default rakho:
   - Framework Preset: **Other**
   - Build Command: *(khaali chhoro — koi build step nahi hai)*
   - Output Directory: *(khaali chhoro — repo root hi site hai)*
4. **Deploy** dabao. Kuch seconds mein live link mil jayega, jese `https://ai-video-editor.vercel.app`.

Har nayi `git push` par Vercel khud dobara deploy kar dega.

## Local test

Kisi bhi static server se chala sakte ho, jese:

```bash
npx serve .
# ya
python3 -m http.server 8000
```

Phir browser mein `http://localhost:8000` kholo. (File ko seedha double-click karke bhi khul jati hai, lekin server par localStorage zyada reliable chalta hai.)
