#!/usr/bin/env node

import { program } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import fs from 'fs';
import path from 'path';
import ignore from 'ignore';

const IGNORED_NAMES = new Set(['.git', 'node_modules', '.next', 'dist', 'build', '.env']);
const ALLOWED_EXTS = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.cpp', '.c', '.h', '.rs', '.go', '.html', '.css', '.json', '.md'
]);
const MAX_FILE_BYTES = 100_000;

function loadIgnoreRules(targetDir) {
  const ig = ignore();
  const gitignorePath = path.join(targetDir, '.gitignore');
  if (fs.existsSync(gitignorePath)) {
    ig.add(fs.readFileSync(gitignorePath, 'utf8'));
  }
  return ig;
}

function collectFiles(currentDir, baseDir, ig, found = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });

  for (const entry of entries) {
    if (IGNORED_NAMES.has(entry.name) || entry.isSymbolicLink()) {
      continue;
    }

    const fullPath = path.join(currentDir, entry.name);
    // Normalize to forward slashes because the `ignore` package expects POSIX-style relative paths
    const relativePath = path.relative(baseDir, fullPath).split(path.sep).join('/');

    if (!relativePath || ig.ignores(relativePath)) {
      continue;
    }

    if (entry.isDirectory()) {
      collectFiles(fullPath, baseDir, ig, found);
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!ALLOWED_EXTS.has(ext)) {
        continue;
      }

      const { size } = fs.statSync(fullPath);
      if (size > 0 && size <= MAX_FILE_BYTES) {
        found.push({
          path: relativePath,
          size,
          fullPath
        });
      }
    }
  }

  return found;
}

program
  .name('repovue')
  .description('RepoVue CLI')
  .version('1.0.0');

program
  .command('map [directory]')
  .description('Scan a directory and preview files eligible for architecture mapping')
  .action((directory = '.') => {
    const targetDir = path.resolve(process.cwd(), directory);
    const spinner = ora(`Scanning ${targetDir}`).start();

    try {
      if (!fs.existsSync(targetDir) || !fs.statSync(targetDir).isDirectory()) {
        spinner.fail('Target path is not a valid directory.');
        process.exitCode = 1;
        return;
      }

      const ig = loadIgnoreRules(targetDir);
      const files = collectFiles(targetDir, targetDir, ig);

      if (files.length === 0) {
        spinner.warn('No matching source files found.');
        return;
      }

      spinner.succeed(`Found ${files.length} eligible files.`);
      console.log(chalk.cyan('\nSample scanned files:'));
      for (const file of files.slice(0, 10)) {
        console.log(`  ${chalk.white(file.path)} ${chalk.gray(`(${file.size} bytes)`)}`);
      }
      if (files.length > 10) {
        console.log(chalk.gray(`  ...and ${files.length - 10} more`));
      }
      console.log();
    } catch (err) {
      spinner.fail('Scan failed.');
      console.error(chalk.red(err.message));
      process.exitCode = 1;
    }
  });

program.parse();