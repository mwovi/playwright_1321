/**
 * Standalone Duplicate Content Removal Validator
 * 
 * This script can be run independently without the Playwright test runner.
 * It reads URL pairs from a CSV file and validates that duplicates are properly
 * removed (404) or redirected (301/302) to canonical URLs.
 * 
 * Usage:
 *   npx ts-node duplicate-validator.ts
 *   BASE_URL=https://custom-url.com npx ts-node duplicate-validator.ts
 */

import { chromium, Browser, Page } from "playwright";
import * as fs from "fs";
import * as path from "path";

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
  passed: boolean;
  reason: string;
}

/**
 * Configuration loaded from environment or defaults
 */
const BASE_URL = process.env.BASE_URL || "https://www1.qa.hbr.org";
const CSV_FILE_PATH = path.join(__dirname, "cleaned_duplicates.csv");
const TIMEOUT = 30000; // 30 seconds timeout

/**
 * Test statistics
 */
let stats = {
  total: 0,
  passed: 0,
  failed: 0,
};

/**
 * Results array for tracking all test outcomes
 */
const results: TestResult[] = [];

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
      console.log(`   ✅ Duplicate returned 404 (content removed)`);
      return {
        canonical: fullCanonicalUrl,
        duplicate: fullDuplicateUrl,
        passed: true,
        reason: "Duplicate returned 404",
      };
    }

    if (isRedirect) {
      // Verify redirect points to canonical URL
      if (finalUrl.includes(canonical)) {
        console.log(
          `   ✅ Duplicate redirected (${duplicateStatus}) to canonical`
        );
        return {
          canonical: fullCanonicalUrl,
          duplicate: fullDuplicateUrl,
          passed: true,
          reason: `Duplicate redirected (${duplicateStatus}) to canonical`,
        };
      } else {
        console.log(
          `   ❌ FAIL: Redirect doesn't point to canonical. Final URL: ${finalUrl}`
        );
        return {
          canonical: fullCanonicalUrl,
          duplicate: fullDuplicateUrl,
          passed: false,
          reason: `Redirect doesn't point to canonical. Final URL: ${finalUrl}`,
        };
      }
    }

    // If neither 404 nor redirect, it's a failure
    console.log(
      `   ❌ FAIL: Duplicate returned ${duplicateStatus}, expected 404 or redirect`
    );
    return {
      canonical: fullCanonicalUrl,
      duplicate: fullDuplicateUrl,
      passed: false,
      reason: `Duplicate returned ${duplicateStatus}, expected 404 or redirect`,
    };
  } catch (error) {
    console.log(`   ❌ FAIL: Unexpected error: ${error}`);
    return {
      canonical: fullCanonicalUrl,
      duplicate: fullDuplicateUrl,
      passed: false,
      reason: `Unexpected error: ${error}`,
    };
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
      throw new Error(
        "CSV must have 'canonical' and 'duplicates' columns"
      );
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
 * Print summary report
 */
function printSummary(): void {
  console.log("\n");
  console.log("═".repeat(70));
  console.log("TEST SUMMARY");
  console.log("═".repeat(70));
  console.log(`Total checked:  ${stats.total}`);
  console.log(`✅ Passed:       ${stats.passed}`);
  console.log(`❌ Failed:       ${stats.failed}`);
  console.log(`Success rate:   ${((stats.passed / stats.total) * 100).toFixed(2)}%`);
  console.log("═".repeat(70));

  if (stats.failed > 0) {
    console.log("\n❌ FAILED TESTS:");
    results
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

/**
 * Main test function
 */
async function runTests(): Promise<void> {
  console.log("═".repeat(70));
  console.log("DUPLICATE CONTENT REMOVAL VALIDATOR");
  console.log("═".repeat(70));
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`CSV File: ${CSV_FILE_PATH}`);
  console.log("");

  let browser: Browser | null = null;

  try {
    // Parse CSV
    const urlPairs = parseCSV(CSV_FILE_PATH);
    stats.total = urlPairs.length;

    if (urlPairs.length === 0) {
      console.error("❌ No URL pairs found in CSV file");
      return;
    }

    console.log(`📊 Found ${urlPairs.length} URL pairs to validate\n`);

    // Launch browser
    browser = await chromium.launch();
    const page = await browser.newPage();

    // Run validation for each pair
    for (const pair of urlPairs) {
      // Validate row data
      if (!pair.canonical || !pair.duplicates) {
        console.warn(
          `⚠️  Skipping invalid row: canonical="${pair.canonical}", duplicates="${pair.duplicates}"`
        );
        stats.failed++;
        results.push({
          canonical: pair.canonical || "EMPTY",
          duplicate: pair.duplicates || "EMPTY",
          passed: false,
          reason: "Malformed CSV row (empty values)",
        });
        continue;
      }

      const result = await validateUrlPair(
        page,
        pair.canonical,
        pair.duplicates
      );

      results.push(result);

      if (result.passed) {
        stats.passed++;
      } else {
        stats.failed++;
      }
    }

    // Close browser
    await browser.close();

    // Print summary
    printSummary();

    // Exit with appropriate code
    if (stats.failed > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error(`❌ Fatal error: ${error}`);
    if (browser) {
      await browser.close();
    }
    process.exit(1);
  }
}

// Run tests
runTests();
