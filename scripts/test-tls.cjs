const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function testTlsCredentials(certificateDirectory) {
  const directory =
    certificateDirectory || fs.mkdtempSync(path.join(os.tmpdir(), 'anagram-test-tls-'));
  const key = path.join(directory, 'key.pem');
  const cert = path.join(directory, 'cert.pem');
  try {
    if (!certificateDirectory)
      execFileSync(
        process.env.OPENSSL || 'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-days',
          '1',
          '-subj',
          '/CN=localhost',
          '-addext',
          'subjectAltName=DNS:localhost,IP:127.0.0.1',
          '-keyout',
          key,
          '-out',
          cert,
        ],
        { stdio: 'ignore' },
      );
    return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
  } finally {
    if (!certificateDirectory) fs.rmSync(directory, { recursive: true, force: true });
  }
}
module.exports = { testTlsCredentials };
