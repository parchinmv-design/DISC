/** Inline styles and table layout keep the code readable without images or external fonts. */
export function verificationMessage(code: string) {
  if (!/^\d{6}$/.test(code)) throw new Error('Ожидается шестизначный код подтверждения.');
  return {
    subject: `${code} — ваш код подтверждения CSID`,
    text: `CSID · Пространство для мысли\n\nПодтвердите вашу почту\n\nВаш код: ${code}\n\nВведите его в открытом окне CSID. Код действует 10 минут и используется один раз.\n\nНикому не передавайте этот код. Если вы не запрашивали письмо, просто проигнорируйте его.\n\nhttps://csid.site`,
    html: `<!doctype html>
<html lang="ru" dir="ltr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>Подтверждение почты CSID</title>
  <style>
    @media (max-width: 480px) { .card-content { padding: 28px 22px !important; } }
    @media (prefers-color-scheme: dark) {
      body, .email-background { background-color: #111b17 !important; }
      .email-card { background-color: #1c2a22 !important; border-color: #34473b !important; }
      .email-text { color: #f0f4eb !important; }
      .email-muted { color: #b9c5bc !important; }
      .email-accent { color: #b8d4b5 !important; }
      .code-panel { background-color: #263f30 !important; border-color: #45644a !important; }
      .email-divider { border-color: #34473b !important; }
    }
  </style>
</head>
<body class="email-background" style="margin:0;padding:0;width:100%;background-color:#f4f5ef;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">Подтвердите почту и продолжите разговор в CSID. Код действует 10 минут.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" class="email-background" style="background-color:#f4f5ef;">
    <tr><td align="center" style="padding:40px 16px;">
      <!--[if mso]><table role="presentation" width="520" align="center"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:520px;">
        <tr><td style="padding:0 8px 24px;">
          <a href="https://csid.site" class="email-accent" style="color:#315643;text-decoration:none;font-size:30px;font-weight:700;letter-spacing:-1.5px;">csid<span style="color:#9aa989;">.</span></a>
          <p class="email-muted" style="margin:7px 0 0;color:#747d72;font-size:12px;line-height:18px;letter-spacing:1.2px;">ПРОСТРАНСТВО ДЛЯ МЫСЛИ</p>
        </td></tr>
        <tr><td class="email-card card-content" style="padding:40px;background-color:#ffffff;border:1px solid #e0e5da;border-radius:24px;">
          <p class="email-accent" style="margin:0 0 14px;color:#52745b;font-size:12px;line-height:18px;font-weight:700;letter-spacing:1px;">ВАШ ВХОД В СООБЩЕСТВО</p>
          <h1 class="email-text" style="margin:0 0 18px;color:#243b2d;font-size:28px;line-height:35px;font-weight:600;letter-spacing:-0.6px;">Подтвердите<br>вашу почту</h1>
          <p class="email-muted" style="margin:0 0 26px;color:#64705f;font-size:15px;line-height:24px;">Замечать детали. Делиться мыслями. Находить собеседников. Остался один шаг — введите код в открытом окне CSID.</p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
            <tr><td align="center" class="code-panel" style="padding:24px 12px;background-color:#edf2e7;border:1px solid #dce5d4;border-radius:16px;">
              <p class="email-muted" style="margin:0 0 12px;color:#64705f;font-size:12px;line-height:18px;">Ваш код подтверждения</p>
              <div class="email-text" style="color:#284632;font-family:'Courier New',Courier,monospace;font-size:36px;line-height:44px;font-weight:700;letter-spacing:7px;">${code}</div>
              <p class="email-accent" style="margin:12px 0 0;color:#52745b;font-size:12px;line-height:18px;">Действует 10 минут · используется один раз</p>
            </td></tr>
          </table>
          <div class="email-divider" style="margin-top:28px;padding-top:22px;border-top:1px solid #e7ebe2;">
            <p class="email-muted" style="margin:0;color:#747d72;font-size:12px;line-height:20px;">Никому не передавайте этот код. Если вы не запрашивали письмо, просто проигнорируйте его.</p>
          </div>
        </td></tr>
        <tr><td align="center" style="padding:24px 12px 0;">
          <p class="email-muted" style="margin:0;color:#747d72;font-size:12px;line-height:20px;">Место для вашего взгляда.</p>
          <a href="https://csid.site" class="email-accent" style="color:#52745b;font-size:12px;line-height:24px;text-decoration:underline;">csid.site</a>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`,
  };
}
