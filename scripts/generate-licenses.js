const fs = require('fs');
const path = require('path');
const licenseChecker = require('license-checker');

console.log('Generating third-party licenses...');

const projectRoot = path.resolve(__dirname, '..');

licenseChecker.init(
  {
    start: projectRoot,
    production: true,
  },
  (err, packages) => {
    if (err) {
      console.error('Error generating licenses:', err);
      process.exit(1);
    }

    try {
      let output = '================================================================================\n';
      output += 'MOVIEALBUM - THIRD-PARTY SOFTWARE LICENSES AND NOTICES\n';
      output += '================================================================================\n\n';
      output += 'This software includes third-party open-source components.\n';
      output += 'The following list provides details about their licenses, copyrights, and notices.\n\n';

      for (const [pkgName, info] of Object.entries(packages)) {
        // Skip self
        if (pkgName.startsWith('movie-album@')) continue;

        output += '--------------------------------------------------------------------------------\n';
        output += `Package:    ${pkgName}\n`;
        output += `License:    ${info.licenses || 'Unknown'}\n`;
        if (info.repository) output += `Repository: ${info.repository}\n`;
        if (info.publisher) output += `Publisher:  ${info.publisher}\n`;
        output += '--------------------------------------------------------------------------------\n';

        if (info.licenseFile && fs.existsSync(info.licenseFile)) {
          try {
            const text = fs.readFileSync(info.licenseFile, 'utf-8').trim();
            output += `${text}\n\n`;
          } catch (e) {
            output += `License text could not be read (${info.licenseFile})\n\n`;
          }
        } else {
          output += `(License: ${info.licenses})\n\n`;
        }
      }

      const outDir = path.resolve(__dirname, '../licenses');
      if (!fs.existsSync(outDir)) {
        fs.mkdirSync(outDir, { recursive: true });
      }

      const outFile = path.join(outDir, 'THIRD_PARTY_LICENSES.txt');
      fs.writeFileSync(outFile, output, 'utf-8');
      console.log(`Successfully generated licenses at: ${outFile}`);
    } catch (writeErr) {
      console.error('Error writing license file:', writeErr);
      process.exit(1);
    }
  }
);
