import nodemailer from 'nodemailer';
import { verificationMessage } from './verification-email.js';

export interface VerificationMailer {
  sendCode(email: string, code: string): Promise<void>;
}
export interface SmtpConfiguration {
  host: string;
  port: number;
  user: string;
  password: string;
  from: string;
}
export function smtpMailer(config: SmtpConfiguration): VerificationMailer & { verify(): Promise<void> } {
  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    requireTLS: config.port !== 465,
    auth: { user: config.user, pass: config.password },
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  });
  return {
    async verify() {
      await transport.verify();
    },
    async sendCode(email, code) {
      const result = await transport.sendMail({
        from: { name: 'CSID', address: config.from },
        to: email,
        ...verificationMessage(code),
      });
      if (!result.accepted?.length) throw new Error('SMTP recipient was not accepted.');
    },
  };
}
