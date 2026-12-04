import assert from 'node:assert/strict';
import test from 'node:test';
import nodemailer from 'nodemailer';
import { verificationMessage } from '../src/verification-email.js';

test('verification email keeps text and HTML alternatives, a selectable code and no external assets', async () => {
  const message = verificationMessage('123456');
  assert.match(message.subject, /CSID/);
  assert.match(message.text, /123456/);
  assert.match(message.html, />123456<\/div>/);
  assert.match(message.html, /lang="ru"/);
  assert.match(message.html, /10 минут/);
  assert.doesNotMatch(message.html, /<script|<img|<iframe|<form|Xid|xid\./i);
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const result = await transport.sendMail({
    from: 'CSID <sender@example.test>',
    to: 'reader@example.test',
    ...message,
  });
  const mime = result.message.toString();
  assert.match(mime, /multipart\/alternative/);
  assert.match(mime, /text\/plain/);
  assert.match(mime, /text\/html/);
  assert.match(mime, /charset=utf-8/i);
  assert.throws(() => verificationMessage('<test>'));
});
