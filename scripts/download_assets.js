const fs = require('fs');
const path = require('path');

const ASSETS = [
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2019/06/logo-1.png', dest: 'apps/web/public/images/logo.png', desc: 'Main Comfort Chauffeurs Logo' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2024/08/mercedese-s-class-800x402.jpg', dest: 'apps/web/public/images/vehicles/mercedes-benz-s-class-580-e.jpg', desc: 'Mercedes Benz S-Class 580 E card image' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2020/11/mercedese-e-class-800x402.jpg', dest: 'apps/web/public/images/vehicles/mercedes-benz-e-class.jpg', desc: 'Mercedes Benz E-Class card image' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2020/11/Mercedes-Benz-S-Class-800x402.jpg', dest: 'apps/web/public/images/vehicles/mercedes-benz-s-class-350.jpg', desc: 'Mercedes Benz S-Class S 350 card image' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2020/11/mercedess-v-class-800x402.jpg', dest: 'apps/web/public/images/vehicles/mercedes-benz-v-class.jpg', desc: 'Mercedes Benz V-Class card image' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2024/08/bilal-1024x1024.jpg', dest: 'apps/web/public/images/ceo.jpg', desc: 'Message from CEO portrait' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2024/08/mercedes-benz-banner.png', dest: 'apps/web/public/images/mercedes-benz-banner.png', desc: 'Mercedes-Benz fleet banner' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2019/06/SLIDE_01.jpg', dest: 'apps/web/public/images/hero/slide-1.jpg', desc: 'Hero Slide 1: Business Travelling' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2020/11/271121644_1775159862689559_5134005226584294065_n.jpg', dest: 'apps/web/public/images/hero/slide-2.jpg', desc: 'Hero Slide 2: Airport Transfers' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2019/06/SLIDE_03.jpg', dest: 'apps/web/public/images/hero/slide-3.jpg', desc: 'Hero Slide 3: Events Ride' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2020/11/117987244_1394961990709350_8108467979908552733_n.jpg', dest: 'apps/web/public/images/hero/slide-4.jpg', desc: 'Hero Slide 4: Wedding Transfers' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2024/08/comfort.jpg', dest: 'apps/web/public/images/comfort-bg.jpg', desc: 'Comfort section background' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2020/11/rental-lights-bg-j.jpg', dest: 'apps/web/public/images/lights-bg.jpg', desc: 'City lights atmosphere background' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2018/02/310062703_959715614969529_6611264070252549209_n-755x500.jpg', dest: 'apps/web/public/images/gallery/gallery-1.jpg', desc: 'Gallery image 1' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2018/02/118767906_1410194129186136_446292402538850503_n-755x500.jpg', dest: 'apps/web/public/images/gallery/gallery-2.jpg', desc: 'Gallery image 2' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2018/02/199967683_1629536777251869_361938421803532788_n-755x500.jpg', dest: 'apps/web/public/images/gallery/gallery-3.jpg', desc: 'Gallery image 3' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2018/02/199375483_1631917293680484_673050218032138696_n-1024x576.jpg', dest: 'apps/web/public/images/about/chauffeurs-1.jpg', desc: 'About Us Chauffeur team image 1' },
  { url: 'https://comfortchauffeur.com/wp-content/uploads/2018/02/196808681_1629548460584034_6416763971355886188_n-1024x1024.jpg', dest: 'apps/web/public/images/about/chauffeurs-2.jpg', desc: 'About Us Chauffeur team image 2' }
];

async function download() {
  const root = path.join(__dirname, '..');
  console.log('Downloading assets from existing site...');

  for (const asset of ASSETS) {
    const fullDest = path.join(root, asset.dest);
    fs.mkdirSync(path.dirname(fullDest), { recursive: true });

    try {
      console.log(`Downloading ${asset.url} -> ${asset.dest}`);
      const res = await fetch(asset.url);
      if (!res.ok) {
        console.warn(`Failed to fetch ${asset.url}: HTTP ${res.status}`);
        continue;
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(fullDest, buffer);
      console.log(`Saved ${asset.dest} (${buffer.length} bytes)`);
    } catch (err) {
      console.error(`Error downloading ${asset.url}:`, err.message);
    }
  }

  // Create ASSET_PROVENANCE.md
  let provenanceContent = `# Comfort Chauffeurs — Asset Provenance Record\n\n`;
  provenanceContent += `All assets below are sourced from the verified production website (https://comfortchauffeur.com/) as documented in \`Comfort_Chauffeurs_Content_and_Design.txt\`.\n\n`;
  provenanceContent += `| Local File | Source URL | Purpose |\n`;
  provenanceContent += `|---|---|---|\n`;
  for (const a of ASSETS) {
    provenanceContent += `| \`${a.dest.replace('apps/web/public/', '')}\` | \`${a.url}\` | ${a.desc} |\n`;
  }
  fs.writeFileSync(path.join(root, 'apps/web/public/ASSET_PROVENANCE.md'), provenanceContent);
  console.log('Created apps/web/public/ASSET_PROVENANCE.md');
}

download();
