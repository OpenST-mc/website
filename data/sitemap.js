import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, "..");

const CONFIG = {
  BASE_URL: "https://openstmc.com/",
  DATABASE_PATH: path.join(root, "archive/data/database.json"),
  SITEMAP_PATH: path.join(root, "sitemap.xml"),
  ROBOTS_PATH: path.join(root, "robots.txt"),
};

// Use ISO 8601 timestamps in sitemap metadata.

function formatFullDate(dateStr) {
  try {
    const d = dateStr ? new Date(dateStr) : new Date();
    return d.toISOString();
  } catch {
    return new Date().toISOString();
  }
}

async function generate() {
  console.log("正在生成 Sitemap & Robots...");

  try {
    // Load the generated archive database for dynamic URLs.
    const rawData = await fs.readFile(CONFIG.DATABASE_PATH, "utf-8");
    const database = JSON.parse(rawData);
    const now = formatFullDate();

    // Include an entry for each submission's stable deep link.
    const urls = database
      .map((item) => {
        const id = item.sub_id || item.id;
        const date = formatFullDate(item.submitDate || item.date);

        return `  <url>
    <loc>${CONFIG.BASE_URL}archive?${id}</loc>
    <lastmod>${date}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.80</priority>
  </url>`;
      })
      .join("\n");

    // Emit a complete XML document for strict sitemap parsers.
    // Keep the XML declaration at the very start of the file.
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset
      xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
      xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
      xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
            http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
  <url>
    <loc>${CONFIG.BASE_URL}</loc>
    <lastmod>${now}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.00</priority>
  </url>
  <url>
    <loc>${CONFIG.BASE_URL}archive</loc>
    <lastmod>${now}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.90</priority>
  </url>
${urls}
</urlset>`;

    // Write the completed sitemap after every entry is assembled.
    await fs.writeFile(CONFIG.SITEMAP_PATH, xml.trim());

    // Use the same canonical domain for robots.txt and the sitemap.
    const robotsContent = `User-agent: *
Allow: /

Sitemap: ${CONFIG.BASE_URL}sitemap.xml
`;
    await fs.writeFile(CONFIG.ROBOTS_PATH, robotsContent);

    console.log("------------------------------------");
    console.log(`成功！已生成 ${database.length + 2} 条链接`);
    console.log(`当前域名: ${CONFIG.BASE_URL}`);
    console.log(`站点地图: ${CONFIG.SITEMAP_PATH}`);
    console.log(`机器人文件: ${CONFIG.ROBOTS_PATH}`);
    console.log("------------------------------------");
  } catch (err) {
    console.error("生成失败:", err.message);
    process.exit(1);
  }
}

void generate();
