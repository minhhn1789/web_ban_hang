const app = document.querySelector('#app');
const statuses = ['Chờ xác nhận','Đã xác nhận','Đang chuẩn bị','Đang giao','Đã giao','Đã hủy'];
const occasions = ['Sinh nhật','Cảm ơn','Kỷ niệm'];
const zones = {'Vùng A · Phường trung tâm':30000,'Vùng B · Phường lân cận':45000};
const defaults = [
  {id:'hong',name:'Hồng Ban Mai',price:490000,stock:8,occasion:'Sinh nhật',image:'pink.webp',description:'Hồng phấn phối lá xanh, gói giấy màu kem.',active:true},
  {id:'trang',name:'Mây Trắng',price:560000,stock:6,occasion:'Cảm ơn',image:'white.webp',description:'Hoa trắng thanh nhẹ phối lá theo mùa.',active:true},
  {id:'cam',name:'Nắng Tháng Tư',price:620000,stock:5,occasion:'Kỷ niệm',image:'peach.webp',description:'Tông cam đào ấm áp với hồng và hoa theo mùa.',active:true},
];
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem('nha-hoa-' + key)) ?? fallback; }
  catch { return fallback; }
};
const save = (key, value) => localStorage.setItem('nha-hoa-' + key, JSON.stringify(value));
let products = read('products', defaults);
let cart = read('cart', {});
let orders = read('orders', []);
let user = sessionStorage.getItem('nha-hoa-user');
let admin = sessionStorage.getItem('nha-hoa-admin') === 'yes';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const money = value => new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND'}).format(value);
const find = id => products.find(product => product.id === id);
const visible = () => products.filter(product => product.active);
const image = product => ['pink.webp','white.webp','peach.webp'].includes(product.image) ? product.image : 'pink.webp';
const cartLines = () => Object.entries(cart).flatMap(([id, qty]) => find(id) ? [{product:find(id),qty}] : []);
const subtotal = () => cartLines().reduce((sum, line) => sum + line.product.price * line.qty, 0);
const available = () => cartLines().length > 0 && cartLines().every(({product,qty}) => product.active && qty <= product.stock);
const option = (label, selected) => '<option' + (label === selected ? ' selected' : '') + '>' + esc(label) + '</option>';
const button = (href, label, alt = false) => '<a class="btn' + (alt ? ' alt' : '') + '" href="' + href + '">' + label + '</a>';
const page = (title, body, extra='') => '<section class="wrap page ' + extra + '"><h1>' + title + '</h1>' + body + '</section>';
const empty = () => '<div class="panel"><p>Giỏ hoa đang trống.</p>' + button('#catalog','Xem bộ sưu tập') + '</div>';
const input = (name,label,type='text',attrs='') => '<label>' + label + '<input name="' + name + '" type="' + type + '" required ' + attrs + '></label>';
function cards(list) {
  return list.length ? '<div class="cards">' + list.map(product =>
    '<article class="card"><a class="crop" href="#product/' + product.id + '" aria-label="Xem ' + esc(product.name) + '"><span class="photo" data-photo="' + image(product) + '" aria-hidden="true"></span></a><div class="row"><h3><a href="#product/' + product.id + '">' + esc(product.name) + '</a></h3><span>' + money(product.price) + '</span></div></article>'
  ).join('') + '</div>' : '<p>Không tìm thấy hoa phù hợp.</p>';
}
function home() {
  return '<section class="wrap hero"><div class="hero-copy"><p class="eyebrow">Bó hoa tươi · Giao nội thành</p><h1>Một bó hoa,<br><em>một lời thương.</em></h1><p>Chọn hoa cho sinh nhật, lời cảm ơn hay một ngày bạn muốn làm ai đó vui.</p>' + button('#catalog','Chọn hoa →') + '</div><span class="photo hero-photo" role="img" aria-label="Bó hoa hồng phấn và kem gói giấy xanh"></span></section><section class="wrap section"><div class="sectionhead"><h2>Hoa được yêu thích</h2><a href="#catalog">Xem bộ sưu tập →</a></div>' + cards(visible().slice(0,3)) + '</section>';
}
function catalog() {
  return page('Bộ sưu tập hoa','<div class="bar"><input id="search" aria-label="Tìm tên hoa" placeholder="Tìm tên hoa" type="search"><select id="occasion" aria-label="Lọc theo dịp"><option value="">Mọi dịp</option>' + occasions.map(item=>option(item)).join('') + '</select></div><div id="results" aria-live="polite">' + cards(visible()) + '</div>');
}
function detail(id) {
  const p = find(id);
  if (!p?.active) return page('Hoa chưa có sẵn',button('#catalog','Về bộ sưu tập'));
  return page(esc(p.name), '<div class="two detail"><span class="photo detail-photo" data-photo="' + image(p) + '" role="img" aria-label="' + esc(p.name) + '"></span><div class="panel"><p class="eyebrow">' + esc(p.occasion) + '</p><h3>' + money(p.price) + '</h3><p>' + esc(p.description) + '</p><p class="muted">' + (p.stock ? 'Còn ' + p.stock + ' bó' : 'Đã hết hoa') + '</p><form class="form" data-form="add" data-id="' + id + '">' + (p.stock ? input('qty','Số lượng','number','min="1" max="' + p.stock + '" value="1"') : '') + '<button class="btn"' + (p.stock ? '' : ' disabled') + '>Thêm vào giỏ</button>' + button('#cart','Xem giỏ hoa',true) + '</form></div></div>');
}
function cartPage() {
  if (!cartLines().length) return page('Giỏ hoa',empty());
  const lines = cartLines().map(({product:p,qty})=>'<div class="row line"><span class="photo thumb" data-photo="' + image(p) + '" aria-hidden="true"></span><a href="#product/' + p.id + '">' + esc(p.name) + '</a><input aria-label="Số lượng ' + esc(p.name) + '" data-qty="' + p.id + '" type="number" min="1" max="' + Math.max(1,p.stock) + '" value="' + qty + '"><strong>' + money(p.price * qty) + '</strong><button class="plain" data-remove="' + p.id + '">Xóa</button></div>').join('');
  return page('Giỏ hoa','<div class="two"><div class="panel">' + lines + '</div><aside class="panel"><h3>Tóm tắt giỏ hoa</h3><div class="row line"><span>Tạm tính</span><strong>' + money(subtotal()) + '</strong></div><p class="muted">Phí giao tính theo vùng ở bước tiếp theo.</p>' + (available() ? button('#checkout','Tiến hành thanh toán →') : '<p>Có hoa không còn đủ số lượng. Vui lòng sửa giỏ.</p>') + '</aside></div>');
}
function checkout() {
  if (!available()) return page('Thanh toán',button('#cart','Kiểm tra giỏ hoa'));
  const day = new Date();
  const minDay = [day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-');
  return page('Thông tin giao hoa','<div class="two"><form class="panel form" data-form="checkout"><h3>Người đặt và người nhận</h3><p class="muted">Dùng thông tin giả khi thử mẫu.</p><div class="pair">' + input('buyer','Tên người đặt') + input('buyerPhone','SĐT người đặt','tel') + input('recipient','Tên người nhận') + input('phone','SĐT người nhận','tel') + '</div><label>Quận/phường giao (vùng mẫu)<select required name="zone" id="zone"><option value="">Chọn vùng giao</option>' + Object.keys(zones).map(item=>option(item)).join('') + '</select></label>' + input('address','Địa chỉ giao chi tiết') + '<div class="pair">' + input('date','Ngày giao','date','min="' + minDay + '"') + '<label>Khung giờ<select name="slot"><option>08:00–11:00</option><option>13:00–17:00</option></select></label></div><label>Lời nhắn trên thiệp<textarea name="note" rows="2" maxlength="220"></textarea></label><label>Phương thức thanh toán<select name="payment"><option>COD</option><option>Chuyển khoản thủ công</option></select></label><button class="btn">Đặt đơn mẫu</button></form><aside class="panel"><h3>Đơn hoa của bạn</h3>' + cartLines().map(({product,qty})=>'<div class="row line"><span>' + esc(product.name) + ' × ' + qty + '</span><span>' + money(product.price * qty) + '</span></div>').join('') + '<div class="row line"><span>Phí giao</span><span id="fee">Chọn vùng giao</span></div><div class="row line"><strong>Tổng cộng</strong><strong id="total">' + money(subtotal()) + '</strong></div></aside></div>');
}
function auth(isAdmin) {
  const title = isAdmin ? 'Đăng nhập quản trị' : 'Đăng nhập khách hàng';
  return page(title,'<form class="panel form" data-form="' + (isAdmin ? 'admin-login' : 'login') + '"><p class="muted">Đăng nhập mô phỏng. Dùng email và mật khẩu giả.</p>' + input('email','Email','email') + input('password','Mật khẩu','password','minlength="4"') + '<button class="btn">Vào bản mẫu</button></form>', 'narrow');
}
function orderDetails(order) {
  return '<p>Mã đơn <strong>' + esc(order.id) + '</strong> · <span class="pill">' + esc(order.status) + '</span></p><p>' + order.lines.map(line=>esc(line.name) + ' × ' + line.qty).join(', ') + '</p><p>Giao ' + esc(order.date) + ' · ' + esc(order.slot) + ' · ' + esc(order.zone) + '</p><p>' + esc(order.payment) + ' · <strong>' + money(order.total) + '</strong></p>';
}
function confirmation(id) {
  const order = orders.find(item=>item.id===id);
  return order ? page('Đã nhận đơn mẫu','<div class="panel">' + orderDetails(order) + button('#catalog','Tiếp tục xem hoa') + '</div>','narrow') : page('Không tìm thấy đơn',button('#catalog','Xem hoa'));
}
function account() {
  if (!user) return auth(false);
  const mine = orders.filter(order=>order.user === user);
  return page('Đơn hoa của tôi','<div class="bar"><span>' + esc(user) + '</span><button class="plain" data-signout="user">Đăng xuất</button></div><div class="panel">' + (mine.length ? mine.map(order=>'<div class="line">' + orderDetails(order) + '</div>').join('') : '<p>Bạn chưa có đơn hoa.</p>') + '</div>');
}
function adminNav() {
  return '<nav class="admin-nav" aria-label="Quản trị"><a href="#admin-products">Sản phẩm</a><a href="#admin-orders">Đơn hàng</a><button class="plain" data-signout="admin">Đăng xuất</button></nav>';
}
function adminProducts() {
  if (!admin) return auth(true);
  return page('Quản lý sản phẩm',adminNav() + '<div class="bar">' + button('#admin-edit','Thêm sản phẩm') + '<input id="admin-product-search" type="search" aria-label="Tìm sản phẩm" placeholder="Tìm sản phẩm"></div><div class="panel scroll"><table><thead><tr><th>Tên hoa</th><th>Giá</th><th>Tồn</th><th>Hiển thị</th><th>Thao tác</th></tr></thead><tbody id="admin-product-rows">' + productRows(products) + '</tbody></table></div>');
}
function productRows(list) {
  return list.length ? list.map(p=>'<tr><td>' + esc(p.name) + '</td><td>' + money(p.price) + '</td><td>' + p.stock + '</td><td>' + (p.active ? 'Đang bán' : 'Đã ẩn') + '</td><td><a href="#admin-edit/' + p.id + '">Chỉnh sửa →</a></td></tr>').join('') : '<tr><td colspan="5">Không tìm thấy sản phẩm.</td></tr>';
}
function editProduct(id) {
  if (!admin) return auth(true);
  const p = find(id) ?? {name:'',price:0,stock:0,occasion:occasions[0],description:'',image:'pink.webp',active:true};
  return page(id ? 'Chỉnh sửa hoa' : 'Thêm sản phẩm',adminNav() + '<form class="panel form narrow" data-form="product" data-id="' + (id ?? '') + '">' + input('name','Tên hoa','text','value="' + esc(p.name) + '"') + '<div class="pair">' + input('price','Giá bán (đ)','number','min="1" value="' + p.price + '"') + input('stock','Số bó trong kho','number','min="0" value="' + p.stock + '"') + '</div><label>Dịp<select name="occasion">' + occasions.map(item=>option(item,p.occasion)).join('') + '</select></label><label>Ảnh mẫu<select name="image">' + ['pink.webp','white.webp','peach.webp'].map(item=>option(item,p.image)).join('') + '</select></label><label>Mô tả<textarea name="description">' + esc(p.description) + '</textarea></label><label>Hiển thị<select name="active">' + ['Đang bán','Đã ẩn'].map(item=>option(item,p.active?'Đang bán':'Đã ẩn')).join('') + '</select></label><button class="btn">Lưu sản phẩm</button></form>');
}
function adminOrders() {
  if (!admin) return auth(true);
  return page('Quản lý đơn hàng',adminNav() + '<div class="bar"><input id="order-search" type="search" aria-label="Tìm mã đơn" placeholder="Tìm mã đơn"><select id="order-status" aria-label="Lọc trạng thái"><option value="">Mọi trạng thái</option>' + statuses.map(item=>option(item)).join('') + '</select></div><div class="panel" id="orders">' + orderRows(orders) + '</div>');
}
function orderRows(list) {
  return list.length ? list.map(order=>'<div class="row line"><div><strong>' + esc(order.id) + '</strong><br>' + esc(order.recipient) + '</div><span class="pill">' + esc(order.status) + '</span><span>' + money(order.total) + '</span><a href="#admin-order/' + order.id + '">Chi tiết →</a></div>').join('') : '<p>Không có đơn phù hợp.</p>';
}
function adminOrder(id) {
  if (!admin) return auth(true);
  const order = orders.find(item=>item.id===id);
  if (!order) return page('Không tìm thấy đơn',adminNav());
  const index = statuses.indexOf(order.status);
  const next = index < 4 ? [statuses[index+1],statuses[5]] : [];
  return page('Chi tiết đơn hàng',adminNav() + '<div class="two"><div class="panel">' + orderDetails(order) + '<p>Người đặt: ' + esc(order.buyer) + ' · ' + esc(order.buyerPhone) + '</p><p>Người nhận: ' + esc(order.recipient) + ' · ' + esc(order.phone) + '</p><p>Địa chỉ: ' + esc(order.address) + '</p><p>Lời nhắn: ' + (esc(order.note) || '—') + '</p></div><div class="panel"><h3>Cập nhật đơn</h3>' + (next.length ? '<form class="form" data-form="order-status" data-id="' + id + '"><label>Trạng thái mới<select name="status">' + next.map(item=>option(item)).join('') + '</select></label><button class="btn">Lưu trạng thái</button></form>' : '<p>Đơn đã kết thúc.</p>') + '</div></div>');
}
function render() {
  const [route,id] = (location.hash.slice(1) || 'home').split('/');
  const views = {home,catalog,product:detail,cart:cartPage,checkout,success:confirmation,login:()=>auth(false),account,'admin-login':()=>admin?adminProducts():auth(true),'admin-products':adminProducts,'admin-edit':editProduct,'admin-orders':adminOrders,'admin-order':adminOrder};
  app.innerHTML = (Object.hasOwn(views,route) ? views[route] : home)(id);
  document.querySelector('#count').textContent = cartLines().reduce((sum,line)=>sum + line.qty,0);
  document.querySelector('#account').href = user ? '#account' : '#login';
}
let messageTimer;
function notify(message) {
  const output = document.querySelector('#message');
  output.textContent = message;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(()=>{ output.textContent = ''; },3200);
}
window.addEventListener('hashchange',()=>{render();window.scrollTo(0,0);app.focus({preventScroll:true});});
app.addEventListener('input',event=>{
  if (event.target.id === 'admin-product-search') {
    const term = event.target.value.trim().toLocaleLowerCase('vi');
    document.querySelector('#admin-product-rows').innerHTML = productRows(products.filter(p=>p.name.toLocaleLowerCase('vi').includes(term)));
  }
  if (['search','occasion'].includes(event.target.id)) {
    const term = document.querySelector('#search').value.trim().toLocaleLowerCase('vi');
    const occasion = document.querySelector('#occasion').value;
    document.querySelector('#results').innerHTML = cards(visible().filter(p=>p.name.toLocaleLowerCase('vi').includes(term) && (!occasion || p.occasion === occasion)));
  }
  if (['order-search','order-status'].includes(event.target.id)) {
    const term = document.querySelector('#order-search').value.trim().toUpperCase();
    const status = document.querySelector('#order-status').value;
    document.querySelector('#orders').innerHTML = orderRows(orders.filter(o=>o.id.includes(term) && (!status || o.status === status)));
  }
});
app.addEventListener('change',event=>{
  const input = event.target;
  if (input.id === 'zone') {
    const fee = zones[input.value];
    document.querySelector('#fee').textContent = fee ? money(fee) : 'Chọn vùng giao';
    document.querySelector('#total').textContent = money(subtotal() + (fee ?? 0));
  }
  if (input.dataset.qty) {
    const id = input.dataset.qty;
    const qty = Number(input.value);
    if (Number.isInteger(qty) && qty > 0 && qty <= find(id).stock) {
      cart[id] = qty;
      save('cart',cart);
    } else notify('Số lượng vượt quá tồn kho hoặc không hợp lệ.');
    render();
  }
});
app.addEventListener('click',event=>{
  const control = event.target.closest('button');
  if (!control) return;
  if (control.dataset.remove) {
    delete cart[control.dataset.remove];
    save('cart',cart);
    render();
  }
  if (control.dataset.signout === 'admin') {
    admin = false;
    sessionStorage.removeItem('nha-hoa-admin');
    location.hash = 'admin-login';
  }
  if (control.dataset.signout === 'user') {
    user = null;
    sessionStorage.removeItem('nha-hoa-user');
    location.hash = 'home';
  }
});
app.addEventListener('submit',event=>{
  const form = event.target;
  event.preventDefault();
  const fields = Object.fromEntries(new FormData(form));
  const id = form.dataset.id;
  switch(form.dataset.form) {
    case 'add': {
      const qty = Number(fields.qty) + (cart[id] ?? 0);
      const product = find(id);
      if (!product?.active || qty > product.stock) return notify('Không đủ số bó để thêm.');
      cart[id] = qty;
      save('cart',cart);
      render();
      notify('Đã thêm hoa vào giỏ.');
      break;
    }
    case 'checkout': {
      if (!available() || !Object.hasOwn(zones,fields.zone)) return notify('Vui lòng kiểm tra lại giỏ và vùng giao.');
      const lines = cartLines().map(({product,qty})=>({id:product.id,name:product.name,price:product.price,qty}));
      const order = {...fields, id:'NH-' + Date.now().toString(36).toUpperCase(), user, lines, total:subtotal()+zones[fields.zone], status:statuses[0]};
      for (const {product,qty} of cartLines()) product.stock -= qty;
      orders.unshift(order);
      cart = {};
      save('orders',orders);
      save('products',products);
      save('cart',cart);
      form.querySelector('button').disabled = true;
      location.hash = 'success/' + order.id;
      break;
    }
    case 'login':
      user = fields.email.trim().toLowerCase();
      sessionStorage.setItem('nha-hoa-user',user);
      location.hash = 'account';
      render();
      break;
    case 'admin-login':
      admin = true;
      sessionStorage.setItem('nha-hoa-admin','yes');
      location.hash = 'admin-products';
      render();
      break;
    case 'product': {
      if (!admin) return;
      const product = {...fields,id:id || 'hoa-' + Date.now().toString(36),name:fields.name.trim(),price:Number(fields.price),stock:Number(fields.stock),active:fields.active==='Đang bán'};
      if (!product.name) return notify('Vui lòng nhập tên hoa.');
      products = id ? products.map(p=>p.id===id ? product : p) : [...products,product];
      save('products',products);
      location.hash = 'admin-products';
      notify('Đã lưu sản phẩm mẫu.');
      break;
    }
    case 'order-status': {
      if (!admin) return;
      const order = orders.find(item=>item.id===id);
      const index = statuses.indexOf(order.status);
      if (index < 0 || index >= 4 || ![statuses[index+1],statuses[5]].includes(fields.status)) return;
      if (fields.status === statuses[5]) {
        for (const line of order.lines) {
          const product = find(line.id);
          if (product) product.stock += line.qty;
        }
        save('products',products);
      }
      order.status = fields.status;
      save('orders',orders);
      render();
      notify('Đã cập nhật đơn mẫu.');
      break;
    }
  }
});
render();

