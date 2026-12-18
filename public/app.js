const tabLogin = document.getElementById('tabLogin');
const tabRegister = document.getElementById('tabRegister');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const alertBox = document.getElementById('alertBox');
const authCard = document.getElementById('authCard');
const profileCard = document.getElementById('profileCard');
const profileDetails = document.getElementById('profileDetails');
const logoutBtn = document.getElementById('logoutBtn');

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function showAlert(message, type = 'error') {
  alertBox.textContent = message;
  alertBox.className = `alert ${type}`;
}

function hideAlert() {
  alertBox.className = 'alert hidden';
}

tabLogin.addEventListener('click', () => {
  tabLogin.classList.add('active');
  tabRegister.classList.remove('active');
  loginForm.classList.remove('hidden');
  registerForm.classList.add('hidden');
  hideAlert();
});

tabRegister.addEventListener('click', () => {
  tabRegister.classList.add('active');
  tabLogin.classList.remove('active');
  registerForm.classList.remove('hidden');
  loginForm.classList.add('hidden');
  hideAlert();
});

// Реєстрація з клієнтською валідацією
registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();

  const username = document.getElementById('regUsername').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const password = document.getElementById('regPassword').value;
  const confirmPassword = document.getElementById('regConfirm').value;

  if (!username || !email || !password || !confirmPassword) {
    return showAlert('Будь ласка, заповніть усі поля форми.');
  }
  if (!EMAIL_REGEX.test(email)) {
    return showAlert('Некоректний формат електронної пошти.');
  }
  if (password.length < 8) {
    return showAlert('Пароль повинен містити мінімум 8 символів.');
  }
  if (password !== confirmPassword) {
    return showAlert('Паролі не співпадають.');
  }

  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, email, password, confirmPassword })
    });
    const data = await res.json();

    if (!res.ok) {
      return showAlert(data.error || 'Помилка реєстрації');
    }

    registerForm.reset();
    tabLogin.click();
    showAlert(data.message, 'success');
  } catch (err) {
    showAlert('Помилка з\'єднання із сервером.');
  }
});

// Вхід у систему
loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  hideAlert();

  const login = document.getElementById('loginInput').value.trim();
  const password = document.getElementById('loginPassword').value;

  if (!login || !password) {
    return showAlert('Введіть логін/пошту та пароль.');
  }

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login, password })
    });
    const data = await res.json();

    if (!res.ok) {
      return showAlert(data.error || 'Помилка автентифікації');
    }

    localStorage.setItem('auth_token', data.token);
    loginForm.reset();
    renderProfile(data.user);
  } catch (err) {
    showAlert('Помилка з\'єднання із сервером.');
  }
});

function renderProfile(user) {
  authCard.classList.add('hidden');
  profileCard.classList.remove('hidden');
  profileDetails.innerHTML = `
    <div><strong>ID користувача:</strong> #${user.id}</div>
    <div><strong>Логін:</strong> ${user.username}</div>
    <div><strong>Електронна пошта:</strong> ${user.email}</div>
    <div><strong>Дата реєстрації:</strong> ${user.created_at || 'Щойно'}</div>
  `;
}

logoutBtn.addEventListener('click', async () => {
  const token = localStorage.getItem('auth_token');
  if (token) {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` }
    }).catch(() => {});
  }
  localStorage.removeItem('auth_token');
  profileCard.classList.add('hidden');
  authCard.classList.remove('hidden');
  showAlert('Ви вийшли із системи.', 'success');
});

// Перевірка активної сесії при завантаженні сторінки
(async function checkSession() {
  const token = localStorage.getItem('auth_token');
  if (!token) return;

  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) {
      const data = await res.json();
      renderProfile(data.user);
    } else {
      localStorage.removeItem('auth_token');
    }
  } catch (e) {}
})();
