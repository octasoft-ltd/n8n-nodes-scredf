# Changelog

## 0.2.0

- Add Document actions for merging, splitting, filling, watermarking, numbering and protecting PDFs
- Fill editable Word and Excel files from binary data, public URLs or saved templates
- Add an optional download name to the PDF and Screenshot options
- Keep existing PDF and screenshot operations, credential fields and binary output defaults
- Check the key and service address before sending a request and refuse API redirects
- Include two example workflows without saved credentials

## 0.1.3

- Show the product name as ScreDF, short for screenshots and PDF. The package name, node type and saved credentials are unchanged

## 0.1.2

- Show Scredf's own error messages. n8n's generic "Bad request" and "Forbidden" text was shown instead
- Tell a short-term rate limit apart from a used-up monthly quota
- List your saved templates, not only the built-in ones
- Send failed items to the error output when "On Error" is set to "Continue (using error output)"
- Use `https://api.scredf.com` as the default address for new credentials. Saved credentials keep working as they are
- Add the Tabloid page size and a quality setting for JPEG and WebP screenshots

## 0.1.1

- Publish from GitHub Actions with npm trusted publishing and provenance

## 0.1.0

- First publishable release of the Scredf community node
- PDF from HTML, a URL, or a built-in template
- Screenshot from a URL or HTML
- Binary output or a temporary download URL
