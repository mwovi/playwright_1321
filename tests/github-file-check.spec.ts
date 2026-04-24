import { test, Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";

/**
 * Interface for CSV row structure
 */
interface URLPair {
  canonical: string;
  duplicates: string;
}

/**
 * Configuration
 */
const CSV_FILE_PATH = path.join(__dirname, "../cleaned_duplicates.csv");
const TIMEOUT = 15000; // 15 seconds timeout

/**
 * Credentials for GitHub authentication
 */
let gitHubCredentials: { username: string; password: string } | null = null;

/**
 * Prompt user for GitHub credentials
 */
function promptForCredentials(): Promise<{ username: string; password: string }> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    rl.question("🔐 GitHub Username: ", (username) => {
      rl.question("🔐 GitHub Password: ", (password) => {
        rl.close();
        resolve({ username, password });
      });
    });
  });
}

/**
 * Authenticate user on GitHub
 */
async function authenticateGitHub(page: Page, username: string, password: string): Promise<boolean> {
  try {
    console.log("🔑 Authenticating with GitHub...");
    
    // Navigate to GitHub
    await page.goto("https://git.harvardbusiness.org/login", {
      waitUntil: "networkidle",
      timeout: TIMEOUT,
    });
    
    // Fill in credentials
    await page.fill('input[name="login"]', username);
    await page.fill('input[name="password"]', password);
    
    // Submit form
    await page.click('input[type="submit"]');
    
    // Wait for navigation
    await page.waitForURL((url) => !url.toString().includes("/login"), {
      timeout: TIMEOUT,
    });
    
    console.log("✅ Successfully authenticated with GitHub");
    return true;
  } catch (error) {
    console.error(`❌ Authentication failed: ${error}`);
    return false;
  }
}

/**
 * Parse CSV file and return array of URL pairs
 */
function parseCSV(filePath: string): URLPair[] {
  try {
    const csvContent = fs.readFileSync(filePath, "utf-8");
    const lines = csvContent.trim().split("\n");

    if (lines.length < 2) {
      throw new Error("CSV file is empty or has no data rows");
    }

    // Parse header
    const headers = lines[0].split(",").map((h: string) => h.trim());
    const canonicalIndex = headers.indexOf("canonical");
    const duplicatesIndex = headers.indexOf("duplicates");

    if (canonicalIndex === -1 || duplicatesIndex === -1) {
      throw new Error("CSV must have 'canonical' and 'duplicates' columns");
    }

    // Parse data rows
    const pairs: URLPair[] = [];
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue; // Skip empty lines

      const columns = line.split(",").map((c: string) => c.trim());
      if (columns.length < 2) {
        console.warn(`⚠️  Skipping malformed row ${i}: ${line}`);
        continue;
      }

      pairs.push({
        canonical: columns[canonicalIndex] || "",
        duplicates: columns[duplicatesIndex] || "",
      });
    }

    return pairs;
  } catch (error) {
    console.error(`❌ Error parsing CSV file: ${error}`);
    throw error;
  }
}

/**
 * Check if XML file for duplicate article exists on GitHub
 */
async function checkFileOnGitHub(page: Page, urlPath: string): Promise<boolean> {
  try {
    // Remove leading slash
    let cleanPath = urlPath.startsWith('/') ? urlPath.substring(1) : urlPath;
    
    // Determine if this is a podcast or article URL
    let contentType: string;
    if (cleanPath.startsWith('podcast/')) {
      contentType = 'podcast-content';
      // Remove the 'podcast/' prefix for podcast URLs
      cleanPath = cleanPath.substring('podcast/'.length);
    } else {
      contentType = 'article-content';
    }
    
    // Build GitHub URL to the blob page for the XML file
    const gitHubUrl = `https://git.harvardbusiness.org/HBRG/hbr.org-content-prod/blob/master/website/${contentType}/${cleanPath}.xml`;
    
    console.log(`   🔍 Checking GitHub: ${gitHubUrl}`);
    
    // Make request to GitHub
    const response = await page.goto(gitHubUrl, {
      timeout: TIMEOUT,
      waitUntil: "domcontentloaded",
    });
    
    if (!response) {
      console.log(`   ⚠️  No response from GitHub`);
      return false;
    }
    
    const status = response.status();
    
    if (status === 404) {
      console.log(`   ✅ File DELETED (GitHub returned 404)`);
      return false; // File doesn't exist
    }
    
    if (status === 200) {
      console.log(`   ❌ File EXISTS (GitHub returned 200)`);
      return true; // File exists
    }
    
    console.log(`   ℹ️  GitHub returned status ${status}`);
    return status === 200;
    
  } catch (error) {
    console.warn(`⚠️ Error checking GitHub: ${error}`);
    return false;
  }
}

// Main test
test.describe("GitHub File Deletion Check", () => {
  let pairs: URLPair[] = [];

  test.beforeAll(async () => {
    pairs = parseCSV(CSV_FILE_PATH);
    console.log(`\n📋 Loaded ${pairs.length} URL pairs from CSV\n`);
    
    // Prompt for credentials if not already provided
    if (!gitHubCredentials) {
      console.log("⚠️  GitHub credentials required to access private repository");
      gitHubCredentials = await promptForCredentials();
    }
  });

  test("Check if duplicate files are deleted from GitHub", async ({ page }) => {
    // Authenticate with GitHub at the start of the test
    if (gitHubCredentials) {
      const authSuccess = await authenticateGitHub(page, gitHubCredentials.username, gitHubCredentials.password);
      if (!authSuccess) {
        throw new Error("Failed to authenticate with GitHub");
      }
    }
    
    let passed = 0;
    let failed = 0;
    const failedPairs: { duplicate: string; reason: string }[] = [];

    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      console.log(`\n[${i + 1}/${pairs.length}] Testing: ${pair.duplicates}`);
      
      const fileDeleted = !(await checkFileOnGitHub(page, pair.duplicates));
      
      if (fileDeleted) {
        console.log(`✅ PASS\n`);
        passed++;
      } else {
        console.log(`❌ FAIL\n`);
        failed++;
        failedPairs.push({
          duplicate: pair.duplicates,
          reason: "File still exists on GitHub",
        });
      }
    }

    // Print summary
    console.log(`\n${'='.repeat(60)}`);
    console.log(`TEST SUMMARY`);
    console.log(`${'='.repeat(60)}`);
    console.log(`Total checked:  ${pairs.length}`);
    console.log(`✅ Passed:       ${passed}`);
    console.log(`❌ Failed:       ${failed}`);
    console.log(`Success rate:   ${((passed / pairs.length) * 100).toFixed(1)}%`);
    console.log(`${'='.repeat(60)}\n`);

    if (failed > 0) {
      console.log(`❌ FAILED PAIRS:\n`);
      failedPairs.forEach((pair, index) => {
        console.log(`${index + 1}. ${pair.duplicate}`);
        console.log(`   Reason: ${pair.reason}\n`);
      });
    }
  });
});

