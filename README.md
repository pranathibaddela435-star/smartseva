# SmartSeva India: deploy with working AI

Files
- index.html: the website
- netlify/functions/ask.js: the AI backend (calls Gemini; the key stays secret)
- netlify.toml: tells Netlify where the function is

Steps
1. Get a free Gemini API key at https://aistudio.google.com/apikey
2. Put this whole folder on Netlify using GitHub ("Add new site" > "Import an existing project") or the Netlify CLI (`netlify deploy --prod`). Plain drag-and-drop of index.html alone will NOT include the function.
3. In Netlify: Site configuration > Environment variables > add GEMINI_API_KEY = your key.
   Optional: GEMINI_MODEL (default gemini-2.5-flash).
4. Redeploy the site (env variables apply only to new deploys).
5. Open the site > Smart AI Tools and ask a question.

Local testing: install the Netlify CLI, then run `netlify dev` in this folder (opening index.html as a plain file cannot reach the function).

Never put the API key inside index.html.
