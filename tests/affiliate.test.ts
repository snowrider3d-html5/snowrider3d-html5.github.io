import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAmazonUrl } from '../src/affiliate.ts';

test('buildAmazonUrl builds /dp/ and /s?k= URLs cleanly with optional tag', () => {
  assert.equal(
    buildAmazonUrl({ asin: 'B0D72TNXSC' }, ''),
    'https://www.amazon.com/dp/B0D72TNXSC'
  );
  assert.equal(
    buildAmazonUrl({ asin: 'B0D72TNXSC' }, 'example-tag-20'),
    'https://www.amazon.com/dp/B0D72TNXSC?tag=example-tag-20'
  );
  assert.equal(
    buildAmazonUrl({ searchQuery: 'Large Print Backlit Keyboard Seniors' }, 'example-tag-20'),
    'https://www.amazon.com/s?k=Large%20Print%20Backlit%20Keyboard%20Seniors&tag=example-tag-20'
  );
});
