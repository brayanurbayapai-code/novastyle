(() => {
  'use strict';

  const CART_KEY = 'novastyle_cart_v2';
  const FAVORITES_KEY = 'novastyle_favorites_v2';
  const AFTER_LOGIN_KEY = 'novastyle_after_login';

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const parseJSON = (value, fallback) => {
    try { return JSON.parse(value) ?? fallback; }
    catch { return fallback; }
  };
  const memoryStore = {};
  const WINDOW_STORE_PREFIX = 'NOVASTYLE_STATE::';
  const readWindowStore = () => {
    try {
      if (!window.name.startsWith(WINDOW_STORE_PREFIX)) return {};
      return parseJSON(window.name.slice(WINDOW_STORE_PREFIX.length), {});
    } catch { return {}; }
  };
  const writeWindowStore = data => {
    try { window.name = WINDOW_STORE_PREFIX + JSON.stringify(data); }
    catch { /* El sitio continúa sin el puente entre archivos locales. */ }
  };
  const storage = {
    get(key) {
      const bridgeValue = readWindowStore()[key];
      if (bridgeValue !== undefined) return bridgeValue;
      try { return window.localStorage.getItem(key) ?? memoryStore[key] ?? null; }
      catch { return memoryStore[key] ?? null; }
    },
    set(key, value) {
      memoryStore[key] = value;
      const bridge = readWindowStore();
      bridge[key] = value;
      writeWindowStore(bridge);
      try { window.localStorage.setItem(key, value); }
      catch { /* El sitio continúa con almacenamiento temporal. */ }
    },
    remove(key) {
      delete memoryStore[key];
      const bridge = readWindowStore();
      delete bridge[key];
      writeWindowStore(bridge);
      try { window.localStorage.removeItem(key); }
      catch { /* Sin acción adicional. */ }
    }
  };

  const money = value => new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency: 'PEN'
  }).format(value);

  const resolveImage = path => {
    try { return new URL(path, document.baseURI).href; }
    catch { return path; }
  };

  const isPagesDirectory = /\/pages\//i.test(window.location.pathname.replace(/\\/g, '/'));
  const pageUrl = filename => isPagesDirectory ? filename : `pages/${filename}`;
  const homeUrl = () => isPagesDirectory ? '../index.html' : 'index.html';

  const getCart = () => parseJSON(storage.get(CART_KEY), []);
  const saveCart = cart => {
    storage.set(CART_KEY, JSON.stringify(cart));
    renderCart();
  };
  const getFavorites = () => parseJSON(storage.get(FAVORITES_KEY), []);
  const saveFavorites = items => storage.set(FAVORITES_KEY, JSON.stringify(items));
  let sessionCache = null;
  const getSession = () => sessionCache;

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const data = await response.json().catch(() => ({ ok: false, message: 'Respuesta no válida del servidor.' }));
    if (!response.ok) throw new Error(data.message || 'No se pudo completar la solicitud.');
    return data;
  }

  function setSession(user) {
    sessionCache = user || null;
    renderAccount();
    renderAuthSession();
  }

  async function loadSession() {
    try {
      const result = await apiRequest('/api/auth/session');
      setSession(result.user);
    } catch {
      setSession(null);
    }
  }

  function injectUI() {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="offcanvas offcanvas-end cart-offcanvas" tabindex="-1" id="cartPanel" aria-labelledby="cartPanelLabel">
        <div class="offcanvas-header border-bottom">
          <div><small class="text-muted">Tu selección</small><h2 class="offcanvas-title fs-5" id="cartPanelLabel">Carrito de compras</h2></div>
          <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Cerrar"></button>
        </div>
        <div class="offcanvas-body d-flex flex-column p-3">
          <div class="flex-grow-1" data-cart-items></div>
          <div data-cart-footer></div>
        </div>
      </div>
      <div class="toast-container position-fixed top-0 end-0 p-3">
        <div class="toast custom-toast" role="status" aria-live="polite" aria-atomic="true" data-app-toast>
          <div class="toast-body d-flex align-items-center gap-2">
            <i class="bi bi-check-circle-fill text-success"></i>
            <span data-toast-message>Listo</span>
            <button type="button" class="btn-close ms-auto" data-bs-dismiss="toast" aria-label="Cerrar"></button>
          </div>
        </div>
      </div>`);
  }

  function showToast(message, icon = 'bi-check-circle-fill text-success') {
    const toastEl = $('[data-app-toast]');
    if (!toastEl || !window.bootstrap) return;
    $('[data-toast-message]', toastEl).textContent = message;
    const iconEl = $('i', toastEl);
    iconEl.className = `bi ${icon}`;
    bootstrap.Toast.getOrCreateInstance(toastEl, { delay: 2400 }).show();
  }

  function productFromCard(card) {
    return {
      id: card.dataset.productId,
      name: card.dataset.productName,
      price: Number(card.dataset.productPrice),
      image: resolveImage(card.dataset.productImage),
      qty: 1
    };
  }

  function addToCart(card) {
    const item = productFromCard(card);
    const cart = getCart();
    const existing = cart.find(product => product.id === item.id);
    if (existing) existing.qty += 1;
    else cart.push(item);
    saveCart(cart);
    showToast(`${item.name} se agregó al carrito`);
  }

  function updateQty(id, change) {
    const cart = getCart();
    const item = cart.find(product => product.id === id);
    if (!item) return;
    item.qty += change;
    saveCart(cart.filter(product => product.qty > 0));
  }

  function removeFromCart(id) {
    saveCart(getCart().filter(item => item.id !== id));
    showToast('Producto eliminado del carrito', 'bi-trash3-fill text-danger');
  }

  function cartItemMarkup(item, fullPage = false) {
    if (fullPage) {
      return `
        <article class="cart-page-item">
          <img src="${item.image}" alt="${item.name}">
          <div class="cart-page-item-info">
            <span class="product-category">NovaStyle</span>
            <h3>${item.name}</h3>
            <span class="cart-item-price">${money(item.price)}</span>
            <div class="qty-control">
              <button type="button" data-qty="-1" data-id="${item.id}" aria-label="Disminuir cantidad">−</button>
              <span>${item.qty}</span>
              <button type="button" data-qty="1" data-id="${item.id}" aria-label="Aumentar cantidad">+</button>
            </div>
          </div>
          <div class="cart-page-item-side">
            <strong>${money(item.price * item.qty)}</strong>
            <button class="remove-cart" type="button" data-remove-cart="${item.id}" aria-label="Eliminar ${item.name}"><i class="bi bi-trash3"></i> Eliminar</button>
          </div>
        </article>`;
    }

    return `
      <article class="cart-item">
        <img src="${item.image}" alt="${item.name}">
        <div>
          <h3>${item.name}</h3>
          <span class="cart-item-price">${money(item.price)}</span>
          <div class="qty-control">
            <button type="button" data-qty="-1" data-id="${item.id}" aria-label="Disminuir cantidad">−</button>
            <span>${item.qty}</span>
            <button type="button" data-qty="1" data-id="${item.id}" aria-label="Aumentar cantidad">+</button>
          </div>
        </div>
        <button class="remove-cart" type="button" data-remove-cart="${item.id}" aria-label="Eliminar ${item.name}"><i class="bi bi-trash3"></i></button>
      </article>`;
  }

  function renderCart() {
    const cart = getCart();
    const quantity = cart.reduce((sum, item) => sum + item.qty, 0);
    $$('[data-cart-count]').forEach(element => element.textContent = quantity);

    const itemsBox = $('[data-cart-items]');
    const footer = $('[data-cart-footer]');
    if (itemsBox && footer) {
      if (!cart.length) {
        itemsBox.innerHTML = '<div class="cart-empty"><i class="bi bi-bag-x"></i><strong>Tu carrito está vacío</strong><p class="mt-2">Agrega prendas desde cualquier sección del catálogo.</p></div>';
        footer.innerHTML = `<a class="btn btn-outline-secondary w-100" href="${homeUrl()}#destacados">Explorar productos</a>`;
      } else {
        itemsBox.innerHTML = cart.map(item => cartItemMarkup(item)).join('');
        const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
        footer.innerHTML = `
          <div class="cart-summary">
            <div class="cart-summary-row"><span>Subtotal</span><strong>${money(subtotal)}</strong></div>
            <p class="small text-muted">El costo de envío se calcula al finalizar.</p>
            <a class="btn btn-brand w-100 py-3" href="${pageUrl('carrito.html')}">Ver carrito completo</a>
          </div>`;
      }
    }

    renderCartPage(cart);
  }

  function renderCartPage(cart = getCart()) {
    const itemsBox = $('[data-cart-page-items]');
    if (!itemsBox) return;

    const quantity = cart.reduce((sum, item) => sum + item.qty, 0);
    const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
    const shipping = subtotal >= 199 || subtotal === 0 ? 0 : 12.90;
    const total = subtotal + shipping;

    $('[data-cart-page-count]').textContent = `${quantity} ${quantity === 1 ? 'producto' : 'productos'}`;
    $('[data-cart-page-subtotal]').textContent = money(subtotal);
    $('[data-cart-page-shipping]').textContent = shipping === 0 ? 'Gratis' : money(shipping);
    $('[data-cart-page-total]').textContent = money(total);

    const orderButton = $('[data-place-order]');
    if (orderButton) orderButton.disabled = cart.length === 0;

    if (!cart.length) {
      itemsBox.innerHTML = `
        <div class="cart-page-empty">
          <i class="bi bi-cart-x"></i>
          <h3>Tu carrito está vacío</h3>
          <p>Explora nuestras colecciones y agrega tus prendas favoritas.</p>
          <a class="btn btn-brand" href="${homeUrl()}#destacados">Ver productos</a>
        </div>`;
      return;
    }

    itemsBox.innerHTML = cart.map(item => cartItemMarkup(item, true)).join('');
  }

  function syncFavorites() {
    const favorites = getFavorites();
    $$('[data-wishlist]').forEach(button => {
      const card = button.closest('[data-product-id]');
      if (!card) return;
      const active = favorites.includes(card.dataset.productId);
      button.classList.toggle('active', active);
      button.innerHTML = `<i class="bi ${active ? 'bi-heart-fill' : 'bi-heart'}"></i>`;
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function toggleFavorite(button) {
    const card = button.closest('[data-product-id]');
    if (!card) return;
    let favorites = getFavorites();
    if (favorites.includes(card.dataset.productId)) {
      favorites = favorites.filter(id => id !== card.dataset.productId);
      showToast('Producto retirado de favoritos', 'bi-heart text-danger');
    } else {
      favorites.push(card.dataset.productId);
      showToast('Producto guardado en favoritos', 'bi-heart-fill text-danger');
    }
    saveFavorites(favorites);
    syncFavorites();
  }

  function filterProducts() {
    const grid = $('[data-catalog-grid]') || $('.product-grid');
    if (!grid) return;
    const search = ($('.site-search input')?.value || '').trim().toLowerCase();
    const selected = $$('[data-category-filter]:checked').map(input => input.value);
    const products = $$('.product-col', grid);
    let visible = 0;

    products.forEach(product => {
      const name = (product.dataset.name || '').toLowerCase();
      const category = (product.dataset.category || '').toLowerCase();
      const matchesSearch = !search || name.includes(search) || category.includes(search);
      const matchesCategory = !selected.length || selected.includes(product.dataset.category);
      const show = matchesSearch && matchesCategory;
      product.classList.toggle('d-none', !show);
      if (show) visible += 1;
    });

    const count = $('[data-result-count]');
    if (count) count.textContent = `${visible} ${visible === 1 ? 'producto' : 'productos'}`;
    const empty = $('[data-empty-state]');
    if (empty) empty.classList.toggle('d-none', visible !== 0);
    const feedback = $('[data-search-feedback]');
    if (feedback) {
      if (search) {
        feedback.textContent = visible ? `Resultados para “${search}”: ${visible} producto(s).` : `No hay resultados para “${search}”.`;
        feedback.classList.remove('d-none');
      } else {
        feedback.classList.add('d-none');
      }
    }
  }

  function clearFilters() {
    $$('[data-category-filter]').forEach(input => { input.checked = false; });
    $$('.site-search input').forEach(input => { input.value = ''; });
    const sort = $('[data-sort]');
    if (sort) sort.value = 'featured';
    sortProducts('featured');
    filterProducts();
  }

  function sortProducts(mode) {
    const grid = $('[data-catalog-grid]');
    if (!grid) return;
    const items = $$('.product-col', grid);
    items.forEach((item, index) => {
      if (item.dataset.originalIndex === undefined) item.dataset.originalIndex = String(index);
    });
    const sorted = [...items].sort((a, b) => {
      if (mode === 'price-asc') return Number(a.dataset.price) - Number(b.dataset.price);
      if (mode === 'price-desc') return Number(b.dataset.price) - Number(a.dataset.price);
      if (mode === 'name-asc') return a.dataset.name.localeCompare(b.dataset.name, 'es');
      return Number(a.dataset.originalIndex) - Number(b.dataset.originalIndex);
    });
    sorted.forEach(item => grid.appendChild(item));
  }

  function renderAccount() {
    const session = getSession();
    $$('[data-account-label]').forEach(label => {
      label.textContent = session ? `Hola, ${session.name}` : 'Bienvenido';
    });
    $$('[data-account-toggle] i').forEach(icon => {
      icon.className = `bi ${session ? 'bi-person-check-fill' : 'bi-person'}`;
    });
    $$('[data-guest-option]').forEach(item => item.classList.toggle('d-none', Boolean(session)));
    $$('[data-user-option]').forEach(item => item.classList.toggle('d-none', !session));
  }

  function renderAuthSession() {
    const formPanel = $('[data-auth-form-panel]');
    const sessionPanel = $('[data-auth-session-panel]');
    if (!formPanel || !sessionPanel) return;
    const session = getSession();
    formPanel.classList.toggle('d-none', Boolean(session));
    sessionPanel.classList.toggle('d-none', !session);
    if (session) {
      $('[data-session-name]').textContent = session.name;
      $('[data-session-email]').textContent = session.email;
    }
  }

  function showAuthMessage(message, type = 'danger') {
    const box = $('[data-auth-message]');
    if (!box) return;
    box.className = `auth-message alert alert-${type}`;
    box.textContent = message;
    box.classList.remove('d-none');
  }

  async function handleRegister(form) {
    const data = new FormData(form);
    const payload = {
      name: String(data.get('name') || '').trim(),
      lastName: String(data.get('lastName') || '').trim(),
      email: String(data.get('email') || '').trim().toLowerCase(),
      phone: String(data.get('phone') || '').trim(),
      password: String(data.get('password') || '')
    };
    const confirmPassword = String(data.get('confirmPassword') || '');

    if (!form.checkValidity()) {
      form.classList.add('was-validated');
      showAuthMessage('Completa correctamente todos los campos obligatorios.');
      return;
    }
    if (payload.password !== confirmPassword) {
      showAuthMessage('Las contraseñas no coinciden.');
      return;
    }

    try {
      const result = await apiRequest('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) });
      setSession(result.user);
      showAuthMessage('Cuenta creada en el servidor. Redirigiendo...', 'success');
      form.reset();
      window.setTimeout(() => {
        const destination = storage.get(AFTER_LOGIN_KEY) || 'login.html';
        storage.remove(AFTER_LOGIN_KEY);
        window.location.href = destination;
      }, 900);
    } catch (error) {
      showAuthMessage(error.message);
    }
  }

  async function handleLogin(form) {
    const data = new FormData(form);
    const payload = {
      email: String(data.get('email') || '').trim().toLowerCase(),
      password: String(data.get('password') || ''),
      remember: Boolean(data.get('remember'))
    };

    if (!form.checkValidity()) {
      form.classList.add('was-validated');
      showAuthMessage('Ingresa un correo y una contraseña válidos.');
      return;
    }

    try {
      const result = await apiRequest('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) });
      setSession(result.user);
      showAuthMessage(`Bienvenido, ${result.user.name}. Sesión iniciada correctamente.`, 'success');
      form.reset();
      window.setTimeout(() => {
        const destination = storage.get(AFTER_LOGIN_KEY);
        storage.remove(AFTER_LOGIN_KEY);
        if (destination) window.location.href = destination;
        else renderAuthSession();
      }, 700);
    } catch (error) {
      showAuthMessage(error.message);
    }
  }

  async function logout() {
    try { await apiRequest('/api/auth/logout', { method: 'POST', body: '{}' }); }
    catch { /* Se limpia la interfaz aunque el servidor no responda. */ }
    setSession(null);
    showToast('Sesión cerrada correctamente', 'bi-box-arrow-right text-primary');
  }

  async function placeOrder() {
    const cart = getCart();
    if (!cart.length) {
      showToast('Tu carrito está vacío', 'bi-cart-x text-danger');
      return;
    }

    if (!getSession()) {
      storage.set(AFTER_LOGIN_KEY, 'carrito.html');
      showToast('Inicia sesión para confirmar tu pedido', 'bi-person-lock text-primary');
      window.setTimeout(() => { window.location.href = pageUrl('login.html'); }, 750);
      return;
    }

    try {
      const result = await apiRequest('/api/orders', { method: 'POST', body: JSON.stringify({ items: cart }) });
      saveCart([]);
      const container = $('.cart-page-section .container');
      if (container) {
        container.insertAdjacentHTML('afterbegin', `
          <div class="order-confirmation" role="status">
            <i class="bi bi-check-circle-fill"></i>
            <div><strong>¡Pedido confirmado!</strong><span>Orden ${result.orderNumber} guardada en el servidor Express.</span></div>
          </div>`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      showToast(`Pedido ${result.orderNumber} confirmado`);
    } catch (error) {
      if (/iniciar sesión/i.test(error.message)) {
        setSession(null);
        storage.set(AFTER_LOGIN_KEY, 'carrito.html');
      }
      showToast(error.message, 'bi-exclamation-circle-fill text-danger');
    }
  }

  injectUI();
  renderCart();
  syncFavorites();
  renderAccount();
  renderAuthSession();
  loadSession();
  $$('[data-current-year]').forEach(element => { element.textContent = new Date().getFullYear(); });

  document.addEventListener('click', event => {
    const add = event.target.closest('.add-cart');
    if (add) addToCart(add.closest('[data-product-id]'));

    const favorite = event.target.closest('[data-wishlist]');
    if (favorite) toggleFavorite(favorite);

    const openCart = event.target.closest('[data-open-cart]');
    if (openCart && window.bootstrap) {
      bootstrap.Offcanvas.getOrCreateInstance($('#cartPanel')).show();
    }

    const qty = event.target.closest('[data-qty]');
    if (qty) updateQty(qty.dataset.id, Number(qty.dataset.qty));

    const remove = event.target.closest('[data-remove-cart]');
    if (remove) removeFromCart(remove.dataset.removeCart);

    const clear = event.target.closest('[data-clear-filters]');
    if (clear) clearFilters();

    const logoutButton = event.target.closest('[data-logout]');
    if (logoutButton) logout();

    const placeOrderButton = event.target.closest('[data-place-order]');
    if (placeOrderButton) placeOrder();

    const forgotPassword = event.target.closest('[data-forgot-password]');
    if (forgotPassword) {
      event.preventDefault();
      showAuthMessage('Para esta demostración, crea una nueva cuenta si no recuerdas tu contraseña.', 'info');
    }
  });

  $$('.site-search').forEach(form => {
    const input = $('input', form);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if ($('[data-catalog-grid]') || $('.product-grid')) filterProducts();
      else if (input?.value.trim()) window.location.href = `${homeUrl()}#destacados`;
    });
    input?.addEventListener('input', filterProducts);
  });

  $$('[data-category-filter]').forEach(input => input.addEventListener('change', filterProducts));
  $('[data-sort]')?.addEventListener('change', event => sortProducts(event.target.value));

  $('[data-register-form]')?.addEventListener('submit', event => {
    event.preventDefault();
    handleRegister(event.currentTarget);
  });

  $('[data-login-form]')?.addEventListener('submit', event => {
    event.preventDefault();
    handleLogin(event.currentTarget);
  });

  $$('.newsletter-form').forEach(form => form.addEventListener('submit', async event => {
    event.preventDefault();
    const input = $('input[type="email"]', form);
    try {
      await apiRequest('/api/newsletter', { method: 'POST', body: JSON.stringify({ email: input?.value || '' }) });
      form.reset();
      showToast('¡Gracias! Tu correo quedó registrado en el servidor.');
    } catch (error) {
      showToast(error.message, 'bi-exclamation-circle-fill text-danger');
    }
  }));

  $('[data-complaint-form]')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const box = $('[data-complaint-message]');
    if (!form.checkValidity()) {
      form.classList.add('was-validated');
      if (box) {
        box.className = 'alert alert-danger';
        box.textContent = 'Completa correctamente los campos obligatorios.';
      }
      return;
    }

    const payload = Object.fromEntries(new FormData(form).entries());
    try {
      const result = await apiRequest('/api/complaints', { method: 'POST', body: JSON.stringify(payload) });
      form.reset();
      form.classList.remove('was-validated');
      if (box) {
        box.className = 'alert alert-success';
        box.innerHTML = `<strong>Registro exitoso.</strong> Código de seguimiento: <span class="text-nowrap">${result.complaintCode}</span>`;
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      if (box) {
        box.className = 'alert alert-danger';
        box.textContent = error.message;
      }
    }
  });
})();
