BigV PORTFOLIO - HOW TO ADD YOUR CONTENT AND PUBLISH

FILES
  index.html        the whole website
  img/me.jpg        your landing page portrait
  img/flyers/       put your graphics and flyers here
  img/photos/       put your photographs here
  img/volunteers/   put pictures of you at volunteer events here
  img/streams/      put thumbnails here (needed only for Facebook livestreams)

1. ADD IMAGES
  Save JPG files into the matching folder. About 1600 px on the long side and under
  400 KB each keeps the site fast. Use simple names: flyer1.jpg, 01.jpg, ieee.jpg
  (lowercase, no spaces).

2. TELL THE SITE ABOUT THEM
  Open index.html in a text editor (Notepad, VS Code). Search for  EDIT HERE.
  Replace the empty  src:""  with your file path and set the title:
    { src:"img/flyers/flyer1.jpg", title:"Convention flyer" },
    { src:"img/photos/01.jpg", title:"Owerri, sunset" },
    { src:"img/volunteers/ieee.jpg", title:"Space to Society", note:"Hosted by IEEE" },
  Add as many lines as you like. Delete placeholder lines you do not need.

3. ADD LIVESTREAMS
  Under  streams:  add a line:
    { title:"Event name", date:"Month Year", url:"https://www.youtube.com/live/XXXXXXXXXXX" },
  YouTube links show their thumbnail automatically.
  For Facebook links add a thumbnail image:  thumb:"img/streams/event.jpg"

4. ADD YOUR LIVE WEBSITES
  Under  sites:  add a line for each website you built:
    { title:"Church Birthday Bot", url:"https://your-site.vercel.app", note:"What it does" },
  Your Vercel dashboard link only works when you are logged in, so link the public
  addresses of your sites here.

5. PUBLISH (free)
  Vercel: vercel.com > Add New > Project > upload this folder (or push it to GitHub
          and import the repository).
  GitHub Pages: create a repository, upload index.html and the img folder, then
          Settings > Pages > deploy from the main branch.
  After any change, upload the folder again.
