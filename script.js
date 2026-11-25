// Ano no rodapé
document.getElementById('ano').textContent = new Date().getFullYear();

// Menu mobile
const toggle = document.querySelector('.nav-toggle');
const nav = document.querySelector('.nav');
toggle.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  toggle.setAttribute('aria-expanded', open);
});
nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => {
  nav.classList.remove('open');
  toggle.setAttribute('aria-expanded', 'false');
}));

// Animação suave ao rolar
const revealEls = document.querySelectorAll('.section__head, .about__text, .card, .segments li, .brand, .steps li, .contact__info, .form, .cta-box');
revealEls.forEach(el => el.classList.add('reveal'));
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('visible'); io.unobserve(e.target); }
  });
}, { threshold: 0.12 });
revealEls.forEach(el => io.observe(el));

// Formulário de contato
// TODO: definir o e-mail de destino e trocar FORM_ENDPOINT (ex.: https://formsubmit.co/ajax/SEU_EMAIL)
const FORM_ENDPOINT = '';
const form = document.getElementById('contact-form');
const statusEl = form.querySelector('.form__status');

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  statusEl.className = 'form__status';
  let valid = true;
  form.querySelectorAll('[required]').forEach(f => {
    const ok = f.value.trim() !== '' && (f.type !== 'email' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value));
    f.classList.toggle('invalid', !ok);
    if (!ok) valid = false;
  });
  if (!valid) {
    statusEl.textContent = 'Por favor, preencha os campos obrigatórios corretamente.';
    statusEl.classList.add('err');
    return;
  }

  if (!FORM_ENDPOINT) {
    statusEl.textContent = 'Formulário em configuração. Por enquanto, entre em contato pelo telefone ou e-mail ao lado.';
    statusEl.classList.add('err');
    return;
  }

  const btn = form.querySelector('button');
  btn.disabled = true; btn.textContent = 'Enviando...';
  try {
    const res = await fetch(FORM_ENDPOINT, {
      method: 'POST',
      headers: { 'Accept': 'application/json' },
      body: new FormData(form)
    });
    if (!res.ok) throw new Error();
    form.reset();
    statusEl.textContent = 'Mensagem enviada com sucesso! Em breve entraremos em contato.';
    statusEl.classList.add('ok');
  } catch {
    statusEl.textContent = 'Não foi possível enviar agora. Tente novamente ou use o telefone/e-mail.';
    statusEl.classList.add('err');
  } finally {
    btn.disabled = false; btn.textContent = 'Enviar mensagem';
  }
});
