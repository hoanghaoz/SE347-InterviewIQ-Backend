import { Logger } from '@nestjs/common';
import { extractText, getDocumentProxy } from 'unpdf';
import { MAX_CV_PAGES } from '../domain/parsing/cv-text';
import { UnpdfTextExtractor } from './unpdf-text-extractor';

jest.mock('unpdf', () => ({
  getDocumentProxy: jest.fn(),
  extractText: jest.fn(),
}));

describe('UnpdfTextExtractor', () => {
  const getProxy = getDocumentProxy as jest.Mock;
  const extract = extractText as jest.Mock;
  const extractor = new UnpdfTextExtractor();
  const pdf = new Uint8Array([37, 80, 68, 70]);
  let loggerWarn: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    loggerWarn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  it('returns the merged text of the document', async () => {
    getProxy.mockResolvedValue({ numPages: 2 });
    extract.mockResolvedValue({ totalPages: 2, text: 'Nguyen Van A' });

    const result = await extractor.extractTextAsync(pdf);

    expect(result._unsafeUnwrap()).toBe('Nguyen Van A');
    expect(extract).toHaveBeenCalledWith({ numPages: 2 }, { mergePages: true });
  });

  it('accepts a document at the exact MAX_CV_PAGES boundary', async () => {
    getProxy.mockResolvedValue({ numPages: MAX_CV_PAGES });
    extract.mockResolvedValue({
      totalPages: MAX_CV_PAGES,
      text: 'Full 20 page CV',
    });

    const result = await extractor.extractTextAsync(pdf);

    expect(result._unsafeUnwrap()).toBe('Full 20 page CV');
    expect(extract).toHaveBeenCalledWith(
      { numPages: MAX_CV_PAGES },
      { mergePages: true },
    );
  });

  it('refuses a document with too many pages without reading it', async () => {
    getProxy.mockResolvedValue({ numPages: 21 });

    const result = await extractor.extractTextAsync(pdf);

    expect(result._unsafeUnwrapErr().message).toContain('too many pages');
    expect(extract).not.toHaveBeenCalled();
  });

  it('turns a broken or password-protected file into an error', async () => {
    getProxy.mockRejectedValue(new Error('InvalidPDFException'));

    const result = await extractor.extractTextAsync(pdf);

    expect(result._unsafeUnwrapErr().message).toBe('Failed to read the PDF.');
    expect(loggerWarn).toHaveBeenCalledWith(
      'PDF text extraction failed: Error',
    );
  });

  it('returns an error and logs warning when extractText fails after opening the document', async () => {
    getProxy.mockResolvedValue({ numPages: 3 });
    extract.mockRejectedValue(new Error('CorruptStream'));

    const result = await extractor.extractTextAsync(pdf);

    expect(result._unsafeUnwrapErr().message).toBe('Failed to read the PDF.');
    expect(loggerWarn).toHaveBeenCalledWith(
      'PDF text extraction failed: Error',
    );
  });

  it('handles non-Error rejections safely', async () => {
    getProxy.mockRejectedValue('unexpected string error');

    const result = await extractor.extractTextAsync(pdf);

    expect(result._unsafeUnwrapErr().message).toBe('Failed to read the PDF.');
    expect(loggerWarn).toHaveBeenCalledWith(
      'PDF text extraction failed: unknown error',
    );
  });
});
