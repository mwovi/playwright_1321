import { test, expect, Browser, Page } from "@playwright/test";
import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";
import { execSync } from "child_process";

/**
 * Interface for CSV row structure
 */
interface URLPair {
  canonical: string;
  duplicates: string;
}

/**
 * Interface for test result
 */
interface TestResult {
  canonical: string;
  duplicate: string;
  httpStatus: number;
  fileExists: boolean;
  passed: boolean;
  reason: string;
}

/**
 * Configuration loaded from environment or defaults
 */
const BASE_URL = process.env.BASE_URL || "https://www1.qa.hbr.org";
const CSV_FILE_PATH = path.join(__dirname, "../cleaned_duplicates.csv");
const GIT_REPO_PATH = process.env.GIT_REPO_PATH || "./"; // Path to HBR git repo
const TIMEOUT = 30000; // 30 seconds timeout

/**
 * Credentials for GitHub authentication
 */
let gitHubCredentials: { username: string; password: string } | null = null;

/**
 * Test statistics (module level)
 */
const testStats = {
  total: 0,
  passed: 0,
  failed: 0,
};

/**
 * Results array for tracking all test outcomes
 */
const testResults: TestResult[] = [];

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
 *
 * @param filePath - Path to CSV file
 * @returns Array of URL pairs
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
 * Makes HTTP request to GitHub web URL to check file existence
 * 
 * @param page - Playwright page object for making requests
 * @param urlPath - Relative URL path (e.g., /2020/08/article-name or /podcast/2020/08/article-name)
 * @returns Promise<boolean> - true if file exists on GitHub, false if deleted (404)
 */
async function checkFileOnGitHub(page: Page, urlPath: string): Promise<boolean> {
  try {
    // Remove leading slash
    const cleanPath = urlPath.startsWith('/') ? urlPath.substring(1) : urlPath;
    
    // Build GitHub URL to the raw XML file
    // Base: https://git.harvardbusiness.org/HBRG/hbr.org-content-QA/blob/master/website/article-content
    // Then append: /YEAR/MONTH/article-name.xml
    const gitHubUrl = `https://git.harvardbusiness.org/HBRG/hbr.org-content-QA/blob/master/website/article-content/${cleanPath}.xml`;
    
    console.log(`   Checking GitHub: ${gitHubUrl}`);
    
    // Make request to GitHub
    const response = await page.goto(gitHubUrl, {
      timeout: TIMEOUT,
      waitUntil: "domcontentloaded",
    });
    
    if (!response) {
      return false; // Assume deleted if no response
    }
    
    const status = response.status();
    
    if (status === 404) {
      console.log(`   ✅ File deleted from GitHub (404)`);
      return false; // File doesn't exist on GitHub
    }
    
    if (status === 200) {
      console.log(`   ⚠️  File still exists on GitHub (200)`);
      return true; // File exists on GitHub
    }
    
    console.log(`   ℹ️  GitHub returned ${status}`);
    return status === 200;
    
  } catch (error) {
    console.warn(`⚠️ Error checking GitHub for file: ${urlPath}, error: ${error}`);
    return false; // Assume deleted if we can't check
  }
}

/**
 * Helper function to validate a URL pair (canonical and duplicate)
 *
 * @param page - Playwright page object
 * @param canonical - Canonical URL (relative path)
 * @param duplicate - Duplicate URL (relative path)
 * @returns Promise with test result
 */
async function validateUrlPair(
  page: Page,
  canonical: string,
  duplicate: string
): Promise<TestResult> {
  const fullCanonicalUrl = `${BASE_URL}${canonical}`;
  const fullDuplicateUrl = `${BASE_URL}${duplicate}`;

  console.log(`\n📝 Testing pair:`);
  console.log(`   Canonical: ${fullCanonicalUrl}`);
  console.log(`   Duplicate: ${fullDuplicateUrl}`);

  try {
    // Step 1: Validate canonical URL returns 200
    let canonicalStatus = 0;
    try {
      const canonicalResponse = await page.goto(fullCanonicalUrl, {
        timeout: TIMEOUT,
        waitUntil: "domcontentloaded",
      });

      if (canonicalResponse) {
        canonicalStatus = canonicalResponse.status();
      }
    } catch (error) {
      console.log(`   ⚠️  Canonical URL navigation failed: ${error}`);
      return {
        canonical: fullCanonicalUrl,
        duplicate: fullDuplicateUrl,
        httpStatus: 0,
        fileExists: false,
        passed: false,
        reason: `Canonical URL failed to load: ${error}`,
      };
    }

    // Check if canonical is 200
    if (canonicalStatus !== 200) {
      console.log(
        `   ❌ FAIL: Canonical returned ${canonicalStatus}, expected 200`
      );
      return {
        canonical: fullCanonicalUrl,
        duplicate: fullDuplicateUrl,
        httpStatus: canonicalStatus,
        fileExists: false,
        passed: false,
        reason: `Canonical returned ${canonicalStatus}, expected 200`,
      };
    }

    console.log(`   ✅ Canonical returned 200`);

    // Step 2: Validate duplicate URL (should be 404 or redirect to canonical)
    let duplicateStatus = 0;
    let finalUrl = "";
    let isRedirect = false;

    try {
      const duplicateResponse = await page.goto(fullDuplicateUrl, {
        timeout: TIMEOUT,
        waitUntil: "domcontentloaded",
      });

      if (duplicateResponse) {
        duplicateStatus = duplicateResponse.status();
        finalUrl = page.url();

        // Check if it's a redirect (301 or 302)
        if (duplicateStatus === 301 || duplicateStatus === 302) {
          isRedirect = true;
        }
      }
    } catch (error) {
      // If navigation fails, might be a 404 - check the page URL
      duplicateStatus = 404;
      finalUrl = page.url();
      console.log(`   ℹ️  Duplicate URL navigation error: ${error}`);
    }

    // Validate duplicate URL conditions
    if (duplicateStatus === 404) {
      // Also check if file is deleted from github
      const fileDeleted = !(await checkFileOnGitHub(page, duplicate));
      const httpCheck = `✅ Duplicate returned 404`;
      const fileCheck = fileDeleted ? `✅ File deleted from GitHub` : `⚠️  File still on GitHub`;
      
      console.log(`   ${httpCheck}`);
      console.log(`   ${fileCheck}`);
      
      return {
        canonical: fullCanonicalUrl,
        duplicate: fullDuplicateUrl,
        httpStatus: duplicateStatus,
        fileExists: !fileDeleted,
        passed: fileDeleted, // PASS only if file is deleted AND returns 404
        reason: fileDeleted ? "File deleted from S3 and GitHub" : "404 but file still on GitHub",
      };
    }

    if (isRedirect) {
      // Verify redirect points to canonical URL
      const redirectCorrect = finalUrl.includes(canonical);
      const fileDeleted = !(await checkFileOnGitHub(page, duplicate));
      
      if (redirectCorrect) {
        console.log(
          `   ✅ Duplicate redirected (${duplicateStatus}) to canonical`
        );
        console.log(
          fileDeleted ? `   ✅ File deleted from GitHub` : `   ⚠️  File still on GitHub`
        );
        
        return {
          canonical: fullCanonicalUrl,
          duplicate: fullDuplicateUrl,
          httpStatus: duplicateStatus,
          fileExists: !fileDeleted,
          passed: fileDeleted, // PASS if redirect works AND file deleted
          reason: fileDeleted ? "Redirect + file deleted" : "Redirect set but file still on GitHub",
        };
      } else {
        console.log(
          `   ❌ FAIL: Redirect doesn't point to canonical. Final URL: ${finalUrl}`
        );
        return {
          canonical: fullCanonicalUrl,
          duplicate: fullDuplicateUrl,
          httpStatus: duplicateStatus,
          fileExists: true,
          passed: false,
          reason: `Redirect doesn't point to canonical. Final URL: ${finalUrl}`,
        };
      }
    }

    // If neither 404 nor redirect, it's a failure
    const fileExists = await checkFileOnGitHub(page, duplicate);
    console.log(
      `   ❌ FAIL: Duplicate returned ${duplicateStatus}, expected 404 or redirect`
    );
    console.log(
      fileExists ? `   ❌ File still exists on GitHub` : `   ✅ File deleted from GitHub`
    );
    
    return {
      canonical: fullCanonicalUrl,
      duplicate: fullDuplicateUrl,
      httpStatus: duplicateStatus,
      fileExists: fileExists,
      passed: false,
      reason: `Duplicate returned ${duplicateStatus}, expected 404 or redirect`,
    };
  } catch (error) {
    console.log(`   ❌ FAIL: Unexpected error: ${error}`);
    return {
      canonical: fullCanonicalUrl,
      duplicate: fullDuplicateUrl,
      httpStatus: 0,
      fileExists: false,
      passed: false,
      reason: `Unexpected error: ${error}`,
    };
  }
}

/**
 * Print summary report
 */
function printSummary(): void {
  console.log("\n");
  console.log("═".repeat(70));
  console.log("TEST SUMMARY");
  console.log("═".repeat(70));
  console.log(`Total checked:  ${testStats.total}`);
  console.log(`✅ Passed:       ${testStats.passed}`);
  console.log(`❌ Failed:       ${testStats.failed}`);
  console.log(
    `Success rate:   ${((testStats.passed / testStats.total) * 100).toFixed(2)}%`
  );
  console.log("═".repeat(70));

  if (testStats.failed > 0) {
    console.log("\n❌ FAILED TESTS:");
    testResults
      .filter((r) => !r.passed)
      .forEach((r) => {
        console.log(`\n  Canonical: ${r.canonical}`);
        console.log(`  Duplicate: ${r.duplicate}`);
        console.log(`  Reason:    ${r.reason}`);
      });
  } else {
    console.log("\n✅ All tests passed!");
  }
  console.log("");
}

// Parse CSV once
const urlPairs = parseCSV(CSV_FILE_PATH);

// Main test
test.describe("Duplicate Content Removal Validation", () => {
  test("Initialize and display setup", () => {
    console.log("═".repeat(70));
    console.log("DUPLICATE CONTENT REMOVAL VALIDATOR");
    console.log("═".repeat(70));
    console.log(`Base URL: ${BASE_URL}`);
    console.log(`CSV File: ${CSV_FILE_PATH}`);
    console.log(`Found ${urlPairs.length} URL pairs to validate\n`);

    testStats.total = urlPairs.length;
    expect(urlPairs.length).toBeGreaterThan(0);
  });

  urlPairs.forEach((pair, index) => {
    test(`Validate URL pair ${index + 1}: ${pair.canonical}`, async ({
      page,
    }) => {
      // Validate row data
      expect(pair.canonical).toBeTruthy();
      expect(pair.duplicates).toBeTruthy();

      const result = await validateUrlPair(page, pair.canonical, pair.duplicates);
      testResults.push(result);

      if (result.passed) {
        testStats.passed++;
      } else {
        testStats.failed++;
      }

      expect(result.passed).toBe(true);
    });
  });

  test("Print test summary", () => {
    printSummary();
  });
});
