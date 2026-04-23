# Duplicate Content Removal Validator

A Playwright-based test suite that validates duplicate content removal from a website using a CSV file. It verifies that:

1. **Canonical URLs** return HTTP 200
2. **Duplicate URLs** either:
   - Return HTTP 404 (content removed), OR
   - Return 301/302 redirects pointing to the canonical URL

## Features

✅ **CSV-driven testing** - Read URL pairs from `cleaned_duplicates.csv`  
✅ **Configurable base URL** - Set via environment variable or use default  
✅ **Comprehensive validation** - Checks both canonical and duplicate URLs  
✅ **Redirect detection** - Validates redirect chains correctly  
✅ **Detailed logging** - PASS/FAIL output for each test pair  
✅ **Summary report** - Statistics on total, passed, and failed tests  
✅ **Error handling** - Gracefully handles malformed CSV rows and network errors  
✅ **Timeout protection** - 30-second timeout per URL validation  

## Project Structure

```
.
├── cleaned_duplicates.csv          # CSV file with canonical and duplicate URLs
├── playwright.config.ts            # Playwright configuration
├── package.json                    # Project dependencies
├── tsconfig.json                   # TypeScript configuration
├── .env.example                    # Example environment variables
├── tests/
│   └── duplicate-removal.spec.ts   # Main test specification
└── duplicate-validator.ts          # Standalone validator script (optional)
```

## Installation

1. **Install dependencies:**

```bash
npm install
```

This will install:
- `@playwright/test` - Playwright testing framework
- `typescript` - TypeScript compiler
- `@types/node` - Node.js type definitions

## Configuration

### Environment Variables

Create a `.env` file in the project root (see `.env.example` for reference):

```bash
# Optional: Custom base URL (defaults to https://www1.qa.hbr.org)
BASE_URL=https://www1.qa.hbr.org
```

Or pass it inline when running tests:

```bash
BASE_URL=https://custom-url.com npm test
```

### CSV File Format

The `cleaned_duplicates.csv` file must have two columns:

```csv
canonical,duplicates
/podcast/2018/05/why-management-practice-matters,/podcast/2018/10/why-management-practice-matters
/2020/08/how-to-fight-discrimination-in-ai,/2020/08/how-to-ensure-your-ai-doesnt-discriminate
```

- **canonical** - Relative URL path that should exist and return 200
- **duplicates** - Relative URL path that should either be 404 or redirect to canonical

## Running Tests

### Run all tests:

```bash
npm test
```

### Run with custom base URL:

```bash
BASE_URL=https://staging.example.com npm test
```

### Run in UI mode (interactive):

```bash
npm run test:ui
```

### Run in headed mode (visible browser):

```bash
npm run test:headed
```

### Debug mode:

```bash
npm run test:debug
```

## Test Output

The test suite will output:

1. **Setup Information:**
   ```
   ════════════════════════════════════════════════════════════
   DUPLICATE CONTENT REMOVAL VALIDATOR
   ════════════════════════════════════════════════════════════
   Base URL: https://www1.qa.hbr.org
   CSV File: /path/to/cleaned_duplicates.csv
   Found 55 URL pairs to validate
   ```

2. **Per-URL Pair Logging:**
   ```
   📝 Testing pair:
      Canonical: https://www1.qa.hbr.org/podcast/2018/05/why-management-practice-matters
      Duplicate: https://www1.qa.hbr.org/podcast/2018/10/why-management-practice-matters
      ✅ Canonical returned 200
      ✅ Duplicate returned 404 (content removed)
   ```

3. **Summary Report:**
   ```
   ════════════════════════════════════════════════════════════
   TEST SUMMARY
   ════════════════════════════════════════════════════════════
   Total checked:  55
   ✅ Passed:       53
   ❌ Failed:       2
   Success rate:   96.36%
   ════════════════════════════════════════════════════════════
   ```

## Test Validation Logic

### Canonical URL Validation
- ✅ **PASS** - Returns HTTP 200
- ❌ **FAIL** - Returns any other status code or fails to load

### Duplicate URL Validation
- ✅ **PASS** - Returns HTTP 404 (content removed)
- ✅ **PASS** - Returns HTTP 301/302 and final URL includes the canonical path
- ❌ **FAIL** - Returns HTTP 200 (duplicate still exists)
- ❌ **FAIL** - Returns non-200, non-404, non-redirect status
- ❌ **FAIL** - Redirects to a URL that doesn't match the canonical path

## Error Handling

The validator handles:
- ✅ Network timeouts (30-second limit per URL)
- ✅ Malformed CSV rows (empty values)
- ✅ Missing CSV file
- ✅ Invalid CSV headers
- ✅ Navigation errors
- ✅ Redirect chain validation

Malformed rows are logged and skipped without stopping the test suite.

## Helper Functions

### `validateUrlPair(page: Page, canonical: string, duplicate: string): Promise<TestResult>`

Validates a single canonical/duplicate URL pair.

**Parameters:**
- `page` - Playwright Page object
- `canonical` - Relative canonical URL path
- `duplicate` - Relative duplicate URL path

**Returns:** `TestResult` object with:
- `canonical` - Full canonical URL
- `duplicate` - Full duplicate URL
- `passed` - Boolean indicating test pass/fail
- `reason` - String describing the result

### `parseCSV(filePath: string): URLPair[]`

Parses CSV file and returns array of URL pairs.

**Parameters:**
- `filePath` - Path to CSV file

**Returns:** Array of `URLPair` objects with `canonical` and `duplicates` properties

## Exit Codes

- `0` - All tests passed
- `1` - One or more tests failed (Playwright test runner behavior)

## Extending the Validator

### Adding Custom Headers

Modify the test before URL navigation:

```typescript
await page.setExtraHTTPHeaders({
  'Authorization': 'Bearer token',
  'Custom-Header': 'value'
});
```

### Changing Timeout

Update the `TIMEOUT` constant in `tests/duplicate-removal.spec.ts`:

```typescript
const TIMEOUT = 60000; // 60 seconds
```

### Adding Custom Validation Logic

Extend the `validateUrlPair` function in `tests/duplicate-removal.spec.ts`.

## Troubleshooting

### "CSV file not found"
- Ensure `cleaned_duplicates.csv` is in the project root
- Check file path in CSV_FILE_PATH constant

### "Cannot find module '@playwright/test'"
- Run `npm install` to install dependencies
- Ensure `node_modules` is not in `.gitignore`

### Tests timing out
- Increase the `TIMEOUT` constant
- Check network connectivity to base URL
- Verify base URL is accessible from your network

### Redirect not detected
- Check that the server is sending proper `Location` header
- Verify the redirect destination matches the canonical path

## CI/CD Integration

For CI/CD pipelines, set the base URL environment variable:

```bash
# GitHub Actions
- run: BASE_URL=https://staging.example.com npm test

# Jenkins
sh 'BASE_URL=https://staging.example.com npm test'

# GitLab CI
script:
  - BASE_URL=https://staging.example.com npm test
```

## License

ISC

## Author

Your organization

---

For more information on Playwright testing, visit [Playwright Documentation](https://playwright.dev).
