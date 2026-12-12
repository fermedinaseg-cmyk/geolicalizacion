// Notificaciones por correo. Por ahora se registran en consola;
// conectar aquí un servicio de correo (SMTP, Resend, SendGrid, etc.).
async function sendEmail(to, subject, text) {
  console.log(`[correo] para=${to} asunto="${subject}"\n${text}\n`);
}
module.exports = { sendEmail };
