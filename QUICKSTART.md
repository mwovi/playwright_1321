# Quick Start Guide

## 1. Install Dependencies

```bash
npm install
```

This installs all required packages for Playwright testing.

## 2. Set Up Environment (Optional)

Create a `.env` file in the project root:

```bash
cp .env.example .env
```

Edit `.env` if you need a custom base URL:

```bash
BASE_URL=https://staging.example.com
```

## 3. Run Tests

### Option A: Using Playwright Test Runner (Recommended)

```bash
npm test
```

**Features:**
- Runs with Playwright test runner
- Detailed HTML report at `playwright-report/`
- Better integration with CI/CD systems
- Shows summary in console

### Option B: Using Standalone Script

First, add ts-node to devDependencies:

```bash
npm install --save-dev ts-node
```

Then run:

```bash
BASE_URL=https://www1.qa.hbr.org npx ts-node duplicate-validator.standalone.ts
```

## 4. View Test Results

### From Test Runner:

The console will display:
- Setup information
- Per-URL test results
- Summary statistics

### HTML Report:

After running tests, view the detailed report:

```bash
npm test && npx playwright show-report
```

## 5. Customize for Your Needs

### Change Base URL at Runtime:

```bash
BASE_URL=https://custom-url.com npm test
```

### Update CSV File:

Edit `cleaned_duplicates.csv` with your URL pairs:

```csv
canonical,duplicates
/path/to/canonical,/path/to/duplicate
```

### Adjust Timeout:

In `tests/duplicate-removal.spec.ts`, find and modify:

```typescript
const TIMEOUT = 30000; // Change to desired milliseconds
```

## Example Output

```
════════════════════════════════════════════════════════════
DUPLICATE CONTENT REMOVAL VALIDATOR
════════════════════════════════════════════════════════════
Base URL: https://www1.qa.hbr.org
CSV File: /path/to/cleaned_duplicates.csv
Found 55 URL pairs to validate

📊 Testing pair:
   Canonical: https://www1.qa.hbr.org/2020/08/article-1
   Duplicate: https://www1.qa.hbr.org/2020/09/article-1
   ✅ Canonical returned 200
   ✅ Duplicate returned 404 (content removed)

[... more pairs ...]

════════════════════════════════════════════════════════════
TEST SUMMARY
════════════════════════════════════════════════════════════
Total checked:  55
✅ Passed:       54
❌ Failed:       1
Success rate:   98.18%
════════════════════════════════════════════════════════════
```

## Troubleshooting

### Dependencies not found?
```bash
rm -rf node_modules package-lock.json
npm install
```

### Tests timing out?
Increase the timeout in `tests/duplicate-removal.spec.ts`:
```typescript
const TIMEOUT = 60000; // 60 seconds
```

### CSV file not found?
Ensure `cleaned_duplicates.csv` is in the project root directory.

### Browser launch failed?
Make sure Playwright browsers are installed:
```bash
npx playwright install
```

## Next Steps

- See [README.md](./README.md) for detailed documentation
- Check [playwright.dev](https://playwright.dev) for advanced Playwright features
- Review test output in `playwright-report/` directory
