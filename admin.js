const SUPABASE_URL='https://inwugycvtaaceugvtfpv.supabase.co';
const SUPABASE_PUBLISHABLE_KEY='sb_publishable_5cTHcYI6byM03VSffW0OlQ_JlBB8D9u';
const supabaseClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);
let rolPersonal='';
let productosCatalogo=[],lotesInventario=[],ofertasRegistradas=[],movimientosRegistrados=[],personalRegistrado=[],visitantesRegistrados=[],baneosRegistrados=[],visitanteSeleccionado='',visitantesSeleccionados=new Set();
const imagenesProductos=new Map();
const imagenPredeterminada='imagen-producto-predeterminada.svg';
const $=selector=>document.querySelector(selector);
const escapar=(valor='')=>String(valor).replace(/[&<>'"]/g,caracter=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[caracter]));
const informar=mensaje=>{$('#adminStatus').textContent=mensaje;};
const imagenProducto=(id,nombre='')=>imagenesProductos.get(Number(id))||imagenesProductos.get(nombre)||imagenPredeterminada;
function mostrarVistaPrevia(imagenSelector,vacioSelector,url=''){const imagen=$(imagenSelector),vacio=$(vacioSelector);imagen.onerror=()=>{imagen.onerror=null;imagen.src=imagenPredeterminada;};imagen.src=url||imagenPredeterminada;imagen.style.display='block';vacio.style.display=url?'none':'block';}

document.addEventListener('error',evento=>{
  const imagen=evento.target;
  if(imagen.tagName!=='IMG'||imagen.dataset.respaldoAplicado) return;
  imagen.dataset.respaldoAplicado='true';
  imagen.src=imagenPredeterminada;
},true);

const ICON_SUN='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>';
const ICON_MOON='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"></path></svg>';
function actualizarTema(){
  const esNoche=document.documentElement.classList.contains('dark-mode');
  document.querySelectorAll('[data-theme-toggle]').forEach(boton=>{
    boton.setAttribute('aria-label',esNoche?'Activar modo claro':'Activar modo noche');
    boton.title=esNoche?'Cambiar a modo claro':'Cambiar a modo noche';
    boton.querySelector('span').innerHTML=esNoche?ICON_SUN:ICON_MOON;
  });
}
document.querySelectorAll('[data-theme-toggle]').forEach(boton=>boton.addEventListener('click',()=>{
  document.documentElement.classList.toggle('dark-mode');
  try{localStorage.setItem('beruTema',document.documentElement.classList.contains('dark-mode')?'noche':'claro')}catch(e){}
  actualizarTema();
}));
actualizarTema();

async function validarSesion(){
  const {data:{session}}=await supabaseClient.auth.getSession();
  if(!session) return mostrarAcceso();
  const {data:rol,error}=await supabaseClient.rpc('mi_rol_personal');
  if(error||!rol){await supabaseClient.auth.signOut();return mostrarAcceso(error?.message||'La cuenta no pertenece al personal autorizado.');}
  rolPersonal=rol;
  $('#adminLogin').classList.add('hidden');$('#adminApp').classList.remove('hidden');
  $('#adminRole').textContent=`Sesión: ${session.user.email} · ${rol}`;
  $('#adminPeopleTab').classList.toggle('hidden',rol!=='jefe');
  $('#adminClientsTab').classList.toggle('hidden',rol!=='jefe');
  $('#adminAccessTab').classList.toggle('hidden',rol!=='jefe');
  $('#adminVisitorsTab').classList.toggle('hidden',rol!=='jefe');
  $('#adminSupportTab').classList.toggle('hidden',rol!=='jefe');
  $('#adminSatisfactionTab').classList.toggle('hidden',rol!=='jefe');
  mostrarSeccion('resumen');
}
function mostrarAcceso(mensaje=''){$('#adminLogin').classList.remove('hidden');$('#adminApp').classList.add('hidden');$('#adminLoginStatus').textContent=mensaje;}
function mostrarFormularioRecuperacion(){
  $('#adminLogin').classList.remove('hidden');
  $('#adminApp').classList.add('hidden');
  $('#adminLoginForm').classList.add('hidden');
  $('#adminForgotPassword').classList.add('hidden');
  $('#adminRecoveryForm').classList.remove('hidden');
  $('#adminLoginStatus').textContent='Crea una contraseña nueva para tu cuenta.';
}
function mostrarSeccion(seccion){
  document.querySelectorAll('[data-admin-section]').forEach(elemento=>elemento.classList.toggle('hidden',elemento.dataset.adminSection!==seccion));
  document.querySelectorAll('[data-admin-tab]').forEach(boton=>boton.classList.toggle('active',boton.dataset.adminTab===seccion));
  if(seccion==='resumen'){cargarReportes();window.bbCargarDashboard?.();}
  if(seccion==='productos') cargarCatalogo();
  if(seccion==='inventario'||seccion==='ofertas') cargarOpciones();
  if(seccion==='ofertas') cargarOfertas();
  if(seccion==='clientes'&&rolPersonal==='jefe') window.bbCargarClientes?.();
  if(seccion==='pedidos') cargarPedidosAdmin();
  if(seccion==='movimientos'){if(window.bbCargarMovimientosFiltrados) window.bbCargarMovimientosFiltrados(); else cargarMovimientos();}
  if(seccion==='personal'&&rolPersonal==='jefe') cargarPersonal();
  if(seccion==='accesos'&&rolPersonal==='jefe') cargarAccesosIP();
  if(seccion==='visitantes'&&rolPersonal==='jefe') cargarVisitantes();
  if(seccion==='soporte'&&rolPersonal==='jefe') window.bbCargarSoporte?.();
  if(seccion==='satisfaccion'&&rolPersonal==='jefe') window.bbCargarSatisfaccion?.();
  if(seccion==='auditoria'){window.bbCargarAuditoria?.();window.bbCargarRespaldos?.();}
}

$('#adminLoginForm').onsubmit=async event=>{
  event.preventDefault();$('#adminLoginStatus').textContent='Validando credenciales…';
  const {error}=await supabaseClient.auth.signInWithPassword({email:$('#adminEmail').value.trim(),password:$('#adminPassword').value});
  if(error){$('#adminLoginStatus').textContent='Correo o contraseña incorrectos.';return;}
  await validarSesion();
};
$('#adminForgotPassword').onclick=async()=>{
  const correo=$('#adminEmail').value.trim();
  if(!correo){$('#adminLoginStatus').textContent='Escribe tu correo laboral para enviarte el enlace.';$('#adminEmail').focus();return;}
  $('#adminForgotPassword').disabled=true;
  try{localStorage.setItem('bbAdminPasswordRecoveryRequestedAt',String(Date.now()));}catch{}
  const redirectTo=`${window.location.origin}${window.location.pathname}`;
  const {error}=await supabaseClient.auth.resetPasswordForEmail(correo,{redirectTo});
  $('#adminForgotPassword').disabled=false;
  if(error){try{localStorage.removeItem('bbAdminPasswordRecoveryRequestedAt');}catch{}}
  $('#adminLoginStatus').textContent=error
    ? `No se pudo enviar el enlace: ${error.message}`
    : 'Si el correo corresponde a una cuenta, recibirás un enlace para cambiar la contraseña.';
};
const enlaceRecuperacion=/[?&]code=|type=recovery/.test(`${window.location.search}${window.location.hash}`);
supabaseClient.auth.onAuthStateChange((event,session)=>{
  if(event==='PASSWORD_RECOVERY'){
    try{localStorage.removeItem('bbAdminPasswordRecoveryRequestedAt');}catch{}
    mostrarFormularioRecuperacion();
  }else if(event==='SIGNED_IN'&&session&&enlaceRecuperacion){
    mostrarFormularioRecuperacion();
  }
});
$('#adminRecoveryForm').onsubmit=async event=>{
  event.preventDefault();
  const password=$('#adminNewPassword').value;
  if(password.length<10){$('#adminLoginStatus').textContent='La contraseña debe tener al menos 10 caracteres.';return;}
  if(password!==$('#adminConfirmPassword').value){$('#adminLoginStatus').textContent='Las contraseñas no coinciden.';return;}
  const {error}=await supabaseClient.auth.updateUser({password});
  if(error){$('#adminLoginStatus').textContent=`No se pudo cambiar la contraseña: ${error.message}`;return;}
  window.history.replaceState({},document.title,`${window.location.pathname}${window.location.search}`);
  $('#adminLoginStatus').textContent='Contraseña actualizada. Iniciando sesión…';
  await validarSesion();
};
$('#adminLogout').onclick=async()=>{await supabaseClient.auth.signOut();rolPersonal='';mostrarAcceso('Sesión cerrada correctamente.');};
document.querySelectorAll('[data-admin-tab]').forEach(boton=>boton.onclick=()=>{
  const seccion=boton.dataset.adminTab;
  if(seccion==='personal'&&rolPersonal!=='jefe')return;
  if(seccion==='roles'&&rolPersonal!=='jefe')return;
  if(seccion==='accesos'&&rolPersonal!=='jefe')return;
  if(seccion==='visitantes'&&rolPersonal!=='jefe')return;
  if(seccion==='soporte'&&rolPersonal!=='jefe')return;
  mostrarSeccion(seccion);
  if(seccion==='roles')cargarRolesRBAC();
  if(seccion==='packs')cargarPacks();
  if(seccion==='analisis')cargarAnalisis();
  if(seccion==='temas')cargarTemas();
});

async function cargarOpciones(){
  const [productos,proveedores,catalogo]=await Promise.all([supabaseClient.rpc('listar_productos_inventario_personal'),supabaseClient.rpc('listar_proveedores_personal'),supabaseClient.from('catalogo_productos').select('id,nombre,url_imagen')]);
  if(productos.error||proveedores.error){informar(productos.error?.message||proveedores.error?.message);return;}
  (catalogo.data||[]).forEach(p=>{imagenesProductos.set(Number(p.id),p.url_imagen||imagenPredeterminada);imagenesProductos.set(p.nombre,p.url_imagen||imagenPredeterminada);});
  const opcionesProductos='<option value="">Selecciona un producto</option>'+(productos.data||[]).map(p=>`<option value="${p.id}">${escapar(p.codigo)} — ${escapar(p.nombre)}</option>`).join('');
  $('#lotProduct').innerHTML=opcionesProductos;$('#offerProduct').innerHTML=opcionesProductos;
  $('#lotProvider').innerHTML='<option value="">Sin proveedor</option>'+(proveedores.data||[]).map(p=>`<option value="${p.id}">${escapar(p.razon_social)}</option>`).join('');
}
async function cargarCatalogo(){
  const lista=$('#adminCatalogList');lista.textContent='Cargando productos…';
  const {data,error}=await supabaseClient.from('catalogo_productos').select('id,codigo,nombre,categoria,marca,url_imagen,fecha_vencimiento,precio_venta,existencias').order('id');
  if(error){lista.textContent=error.message;return;}
  productosCatalogo=data||[];productosCatalogo.forEach(p=>{imagenesProductos.set(Number(p.id),p.url_imagen||imagenPredeterminada);imagenesProductos.set(p.nombre,p.url_imagen||imagenPredeterminada);});
  const categorias=[...new Set(productosCatalogo.map(p=>p.categoria).filter(Boolean))].sort();$('#productCategoryFilter').innerHTML='<option value="">Todas las categorías</option>'+categorias.map(c=>`<option>${escapar(c)}</option>`).join('');
  const categoriasUnicas=[...new Set(productosCatalogo.map(p=>p.categoria).filter(Boolean))].sort();
  const marcasUnicas=[...new Set(productosCatalogo.map(p=>p.marca).filter(Boolean))].sort();
  const selCat=document.querySelector('#adminProductCategory');
  const selMarca=document.querySelector('#adminProductBrand');
  if(selCat) selCat.innerHTML=categoriasUnicas.map(c=>`<option value="${escapar(c)}">${escapar(c)}</option>`).join('');
  if(selMarca) selMarca.innerHTML='<option value="">Sin marca</option>'+marcasUnicas.map(m=>`<option value="${escapar(m)}">${escapar(m)}</option>`).join('');
  renderizarCatalogo();
}
function renderizarCatalogo(){const texto=$('#productSearch').value.trim().toLowerCase(),categoria=$('#productCategoryFilter').value;const datos=productosCatalogo.filter(p=>(!categoria||p.categoria===categoria)&&(!texto||`${p.codigo} ${p.nombre} ${p.marca||''}`.toLowerCase().includes(texto)));const lista=$('#adminCatalogList');lista.innerHTML=datos.length?datos.map(p=>`<article class="admin-list-item"><img src="${escapar(imagenProducto(p.id,p.nombre))}" alt="${escapar(p.nombre)}"><div><strong>${escapar(p.nombre)}</strong><span>${escapar(p.codigo)} � ${escapar(p.categoria)} � S/ ${Number(p.precio_venta).toFixed(2)} � ${p.existencias} unidades</span></div><div class="admin-actions"><button class="icon-btn" data-edit-product="${p.id}" title="Editar">Editar</button><button class="icon-btn" data-toggle-product="${p.id}" data-active="${p.activo!==false}" title="${p.activo!==false?'Desactivar':'Activar'}">${p.activo!==false?'Desactivar':'Activar'}</button></div></article>`).join(''):'No hay productos que coincidan con el filtro.';lista.querySelectorAll('[data-toggle-product]').forEach(boton=>boton.onclick=async()=>{const id=Number(boton.dataset.toggleProduct);const activo=boton.dataset.active!=='true';try{await supabaseClient.rpc('cambiar_estado_producto_personal',{p_id:id,p_activo:activo});informar(activo?'Producto activado.':'Producto desactivado.');cargarCatalogo();}catch(e){informar(e.message);}});
lista.querySelectorAll('[data-edit-product]').forEach(boton=>boton.onclick=()=>{const p=productosCatalogo.find(item=>item.id===Number(boton.dataset.editProduct));$('#adminProductId').value=p.id;$('#adminProductCode').value=p.codigo;$('#adminProductName').value=p.nombre;$('#adminProductCategory').value=p.categoria;$('#adminProductBrand').value=p.marca||'';$('#adminProductImage').value=p.url_imagen||'';$('#adminProductPrice').value=p.precio_venta;$('#adminProductStock').value=p.existencias;$('#adminProductExpiry').value=p.fecha_vencimiento||'';$('#adminProductHeading').textContent=`Editar: ${p.nombre}`;mostrarVistaPrevia('#adminProductPreview','#adminProductPreviewEmpty',p.url_imagen);window.scrollTo({top:0,behavior:'smooth'});
  // cargar angulos existentes
  (async()=>{const {data}=await supabaseClient.from('product_media').select('url,angulo').eq('id_producto',p.id);const map={};(data||[]).forEach(m=>{map[(m.angulo||'').toLowerCase()]=m.url;});document.querySelector('#adminImgRight').value=map['derecho']||'';document.querySelector('#adminImgLeft').value=map['izquierdo']||'';document.querySelector('#adminImgBack').value=map['posterior']||'';document.querySelector('#adminImgDetail').value=map['detalle']||'';document.querySelector('#adminProductVideo').value=p.video_url||'';})();});}
async function cargarReportes(){
  await cargarOpciones();
  const [{data:lotes,error},{data:gestion,error:errorGestion}]=await Promise.all([supabaseClient.rpc('listar_reporte_lotes_personal'),supabaseClient.rpc('resumen_reportes_jefe')]);
  if(error){informar(error.message);return;}
  const registros=lotes||[];lotesInventario=registros;const danados=registros.filter(x=>x.estado==='daniado').length,vencidos=registros.filter(x=>x.estado==='vencido'||x.dias_para_vencer<0).length,porVencer=registros.filter(x=>x.dias_para_vencer>=0&&x.dias_para_vencer<=30).length;
  $('#inventorySummary').innerHTML=`<div><strong>${registros.length}</strong><span>Lotes</span></div><div><strong>${porVencer}</strong><span>Por vencer</span></div><div><strong>${vencidos}</strong><span>Vencidos</span></div><div><strong>${danados}</strong><span>Dañados</span></div>`;
  $('#managementSummary').innerHTML=!errorGestion&&gestion?`<div><strong>${gestion.ventas_confirmadas}</strong><span>Ventas confirmadas</span></div><div><strong>S/ ${Number(gestion.importe_ventas_confirmadas).toFixed(2)}</strong><span>Ingresos</span></div><div><strong>${gestion.pedidos_pendientes}</strong><span>Pagos pendientes</span></div><div><strong>${gestion.productos_en_oferta}</strong><span>Ofertas activas</span></div>`:'<p>Los indicadores de ventas son exclusivos del jefe.</p>';
  renderizarInventario();
}
function renderizarInventario(){const texto=$('#inventorySearch').value.trim().toLowerCase(),estado=$('#inventoryStatusFilter').value;const datos=lotesInventario.filter(l=>(!estado||l.estado===estado)&&(!texto||`${l.producto} ${l.codigo_lote}`.toLowerCase().includes(texto)));$('#inventoryReportList').innerHTML=datos.length?datos.map(l=>`<article class="admin-list-item"><img src="${escapar(imagenProducto(0,l.producto))}" alt="${escapar(l.producto)}"><div><strong>${escapar(l.producto)}</strong><span>Lote ${escapar(l.codigo_lote)} · ${l.existencias_actuales} unidades · ${escapar(l.estado)}</span></div></article>`).join(''):'No hay lotes que coincidan con el filtro.';}
async function cargarOfertas(){const lista=$('#adminOffersList');lista.textContent='Cargando ofertas…';await cargarOpciones();const {data,error}=await supabaseClient.rpc('listar_ofertas_personal');if(error){lista.textContent='No se pudieron cargar las ofertas: '+error.message;return;}ofertasRegistradas=data||[];renderizarOfertas();}
function renderizarOfertas(){const texto=$('#offerSearch').value.trim().toLowerCase(),estado=$('#offerStatusFilter').value;const datos=ofertasRegistradas.filter(o=>(!estado||(estado==='activa')===o.activa)&&(!texto||`${o.producto} ${o.nombre}`.toLowerCase().includes(texto)));$('#adminOffersList').innerHTML=datos.length?datos.map(o=>`<article class="admin-list-item"><img src="${escapar(imagenProducto(o.id_producto,o.producto))}" alt="${escapar(o.producto)}"><div><strong>${escapar(o.producto)}</strong><span>${escapar(o.nombre)} · S/ ${Number(o.precio_oferta).toFixed(2)} · ${o.activa?'Activa':'Inactiva'}</span></div></article>`).join(''):'No hay ofertas que coincidan con el filtro.';}
async function cargarMovimientos(){const lista=$('#adminMovementsList');lista.textContent='Cargando movimientos…';await cargarOpciones();const {data,error}=await supabaseClient.rpc('listar_movimientos_inventario_personal');if(error){lista.textContent='No se pudieron cargar los movimientos: '+error.message;return;}movimientosRegistrados=data||[];renderizarMovimientos();}
function renderizarMovimientos(){const texto=$('#movementSearch').value.trim().toLowerCase(),tipo=$('#movementTypeFilter').value;const datos=movimientosRegistrados.filter(m=>(!tipo||m.motivo===tipo)&&(!texto||m.producto.toLowerCase().includes(texto)));$('#adminMovementsList').innerHTML=datos.length?datos.map(m=>`<article class="admin-list-item"><img src="${escapar(imagenProducto(m.id_producto,m.producto))}" alt="${escapar(m.producto)}"><div><strong>${escapar(m.producto)}</strong><span>${escapar(m.motivo)} · ${m.cantidad} unidades · ${new Date(m.creado_en).toLocaleString('es-CO')}</span></div></article>`).join(''):'No hay movimientos que coincidan con el filtro.';}

async function llamarGestionPersonal(accion,datos={}){
  const {data,error}=await supabaseClient.functions.invoke('crear-personal',{body:{accion,...datos,url_redireccion:`${window.location.origin}${window.location.pathname}`}});
  if(error||data?.error){
    let detalle=data?.error||error?.message||'No se pudo completar la operación.';
    try{const respuesta=error?.context;if(respuesta?.clone){const cuerpo=await respuesta.clone().json();detalle=cuerpo.error||cuerpo.message||detalle;}}catch(e){}
    throw new Error(detalle);
  }
  return data;
}
async function cargarPersonal(){
  const lista=$('#adminStaffList');lista.textContent='Cargando personal…';
  try{const data=await llamarGestionPersonal('listar');personalRegistrado=data.personal||[];renderizarPersonal();}
  catch(error){lista.innerHTML=`<p class="admin-error">${escapar(error.message)}. Verifica que la Edge Function <code>crear-personal</code> esté desplegada.</p>`;}
}
function renderizarPersonal(){
  const texto=$('#staffSearch').value.trim().toLowerCase(),estado=$('#staffStatusFilter').value;
  const datos=personalRegistrado.filter(p=>(!estado||(estado==='activo')===p.activo)&&(!texto||`${p.nombres} ${p.apellidos} ${p.correo} ${p.rol}`.toLowerCase().includes(texto)));
  const lista=$('#adminStaffList');
  lista.innerHTML=datos.length?datos.map(p=>`<article class="admin-list-item staff-item"><div><strong>${escapar(`${p.nombres} ${p.apellidos}`)}</strong><span>${escapar(p.correo)} · ${escapar(p.rol)} · <b class="staff-status ${p.activo?'is-active':'is-inactive'}">${p.activo?'Activo':'Anulado'}</b></span>${p.motivo_anulacion?`<small>Motivo: ${escapar(p.motivo_anulacion)}</small>`:''}</div><div class="staff-actions"><button data-edit-staff="${p.id_usuario}">Editar</button><button data-toggle-staff="${p.id_usuario}">${p.activo?'Anular':'Reactivar'}</button><button data-password-staff="${p.id_usuario}">Contraseña</button><button class="danger" data-delete-staff="${p.id_usuario}">Eliminar</button></div></article>`).join(''):'No hay personas que coincidan con el filtro.';
  lista.querySelectorAll('[data-edit-staff]').forEach(b=>b.onclick=()=>editarPersonal(b.dataset.editStaff));
  lista.querySelectorAll('[data-toggle-staff]').forEach(b=>b.onclick=()=>cambiarEstadoPersonal(b.dataset.toggleStaff));
  lista.querySelectorAll('[data-delete-staff]').forEach(b=>b.onclick=()=>eliminarPersonal(b.dataset.deleteStaff));
lista.querySelectorAll('[data-password-staff]').forEach(b=>b.onclick=()=>cambiarContrasenaPersonal(b.dataset.passwordStaff));
}
function contrasenaEmpleadoFuerte(contrasena){
  return contrasena.length>=10&&/[a-z]/.test(contrasena)&&/[A-Z]/.test(contrasena)&&/\d/.test(contrasena)&&/[@$!%*#?&.]/.test(contrasena);
}
$('#newStaffPassword').addEventListener('input',event=>{
  const password=event.currentTarget.value;
  const cumple=contrasenaEmpleadoFuerte(password);
  const estado=$('#staffPasswordStrength');
  estado.textContent=cumple?'Contraseña segura: cumple todos los requisitos.':'Debe tener al menos 10 caracteres, mayúscula, minúscula, número y un símbolo permitido.';
  estado.classList.toggle('is-valid',cumple);
  estado.classList.toggle('is-invalid',Boolean(password)&&!cumple);
});
function editarPersonal(id){const p=personalRegistrado.find(x=>x.id_usuario===id);if(!p)return;$('#staffUserId').value=p.id_usuario;$('#newStaffNames').value=p.nombres;$('#newStaffLastNames').value=p.apellidos;$('#newStaffEmail').value=p.correo;$('#newStaffEmail').readOnly=true;$('#newStaffPassword').required=false;$('#newStaffPasswordLabel').classList.add('hidden');$('#staffPasswordFeedback').classList.add('hidden');$('#adminStaffHeading').textContent=`Editar: ${p.nombres} ${p.apellidos}`;$('#staffSubmit').textContent='Guardar cambios';$('#staffCancelEdit').classList.remove('hidden');}
function limpiarFormularioPersonal(){const f=$('#adminStaffForm');f.reset();$('#staffPasswordStrength').textContent='Aún no cumple los requisitos.';$('#staffPasswordStrength').classList.remove('is-valid','is-invalid');$('#staffUserId').value='';$('#newStaffEmail').readOnly=false;$('#newStaffPassword').required=true;$('#newStaffPasswordLabel').classList.remove('hidden');$('#staffPasswordFeedback').classList.remove('hidden');$('#adminStaffHeading').textContent='Registrar empleado';$('#staffSubmit').textContent='Registrar empleado';$('#staffCancelEdit').classList.add('hidden');}
async function cambiarEstadoPersonal(id){const p=personalRegistrado.find(x=>x.id_usuario===id);if(!p)return;let motivo=null;if(p.activo){motivo=window.prompt('Motivo de la anulación (obligatorio):');if(!motivo?.trim())return;}try{await llamarGestionPersonal('cambiar_estado',{id_usuario:id,activo:!p.activo,motivo_anulacion:motivo?.trim()||null});informar(p.activo?'Personal anulado.':'Personal reactivado.');cargarPersonal();}catch(error){informar(error.message);}}
async function eliminarPersonal(id){const p=personalRegistrado.find(x=>x.id_usuario===id);if(!p||!window.confirm(`¿Eliminar definitivamente a ${p.nombres} ${p.apellidos}? Esta acción no se puede deshacer.`))return;try{await llamarGestionPersonal('eliminar',{id_usuario:id});informar('Personal eliminado.');cargarPersonal();}catch(error){informar(error.message);}}
async function cambiarContrasenaPersonal(id){const p=personalRegistrado.find(x=>x.id_usuario===id);if(!p)return;document.querySelector('#staffPasswordUserId').value=id;document.querySelector('#staffPasswordTitle').textContent=`Cambiar contraseña: ${p.nombres} ${p.apellidos}`;document.querySelector('#staffPasswordDescription').textContent='La contraseña debe tener al menos 10 caracteres, con mayúscula, minúscula, número y símbolo.';document.querySelector('#staffPasswordNew').value='';document.querySelector('#staffPasswordConfirm').value='';document.querySelector('#staffPasswordStatus').textContent='';const d=document.querySelector('#staffPasswordDialog');if(d)d.showModal();}
document.querySelector('#staffPasswordForm')?.addEventListener('submit',async e=>{e.preventDefault();const id=document.querySelector('#staffPasswordUserId').value;const nueva=document.querySelector('#staffPasswordNew').value;const confirmar=document.querySelector('#staffPasswordConfirm').value;const status=document.querySelector('#staffPasswordStatus');const p=personalRegistrado.find(x=>x.id_usuario===id);if(nueva.length<10){status.textContent='La contraseña debe tener al menos 10 caracteres.';return;}if(!contrasenaEmpleadoFuerte(nueva)){status.textContent='Debe incluir mayúscula, minúscula, número y símbolo.';return;}if(nueva!==confirmar){status.textContent='Las contraseñas no coinciden.';return;}status.textContent='Guardando…';try{await llamarGestionPersonal('cambiar_contrasena',{id_usuario:id,contrasena:nueva});status.textContent=`Contraseña actualizada para ${p?.nombres||''} ${p?.apellidos||''}.`;setTimeout(()=>{document.querySelector('#staffPasswordDialog')?.close();},1200);}catch(error){status.textContent=error.message;}});

$('#adminProductForm').onsubmit=async event=>{event.preventDefault();const valor=id=>$('#'+id).value.trim();
  const precio=Number(valor('adminProductPrice'));
  const existencias=Number(valor('adminProductStock'));
  if(!valor('adminProductCode')||!valor('adminProductName')||!valor('adminProductCategory')||!(precio>0)||!Number.isInteger(existencias)||existencias<0){return informar('Código, nombre, categoría, precio (> 0) y stock (entero ≥ 0) son obligatorios.');}
  const {error}=await supabaseClient.rpc('guardar_producto_personal',{p_id:valor('adminProductId')?Number(valor('adminProductId')):null,p_codigo:valor('adminProductCode'),p_nombre:valor('adminProductName'),p_categoria:valor('adminProductCategory'),p_marca:valor('adminProductBrand')||null,p_precio:precio,p_existencias:existencias,p_url_imagen:valor('adminProductImage')||null,p_descripcion:null,p_fecha_vencimiento:valor('adminProductExpiry')||null});if(error)return informar(error.message);
  // obtener id del producto (nuevo o existente)
  let pid=valor('adminProductId')?Number(valor('adminProductId')):null;
  if(!pid){const {data:prod}=await supabaseClient.from('productos').select('id').eq('codigo',valor('adminProductCode')).maybeSingle();pid=prod?.id;}
  if(pid){
    await supabaseClient.rpc('actualizar_producto_extra_personal',{p_id:pid,p_video_url:valor('adminProductVideo')||null,p_genero:(document.querySelector('#adminProductGender')?.value||'').trim()||null,p_short_presentation:(document.querySelector('#adminShortPresentation')?.value||'').trim()||null,p_verifiable_features:(document.querySelector('#adminVerifiableFeatures')?.value||'').trim()||null,p_benefits_summary:(document.querySelector('#adminBenefitsSummary')?.value||'').trim()||null});
    const items=[];
    const frontal=valor('adminProductImage');
    if(frontal) items.push({url:frontal,tipo:'imagen',angulo:'frontal',orden:0,es_principal:true});
    const right=valor('adminImgRight'); if(right) items.push({url:right,tipo:'imagen',angulo:'derecho',orden:1,es_principal:false});
    const left=valor('adminImgLeft'); if(left) items.push({url:left,tipo:'imagen',angulo:'izquierdo',orden:2,es_principal:false});
    const back=valor('adminImgBack'); if(back) items.push({url:back,tipo:'imagen',angulo:'posterior',orden:3,es_principal:false});
    const detail=valor('adminImgDetail'); if(detail) items.push({url:detail,tipo:'imagen',angulo:'detalle',orden:4,es_principal:false});
    const video=valor('adminProductVideo'); if(video) items.push({url:video,tipo:'video',angulo:'video',orden:5,es_principal:false});
    if(items.length){
      const media=await supabaseClient.rpc('guardar_media_producto_personal',{p_id_producto:pid,p_items:items});
      if(media.error) informar('Producto guardado, pero las imágenes no se pudieron guardar: '+media.error.message);
    }
  }
  if(pid){
    const pack=document.querySelector('#adminProductPack')?.checked||false;
    await supabaseClient.from('productos').update({es_pack:pack}).eq('id',pid);
  }
  informar('Producto guardado.');event.target.reset();$('#adminProductId').value='';$('#adminProductHeading').textContent='Nuevo producto';mostrarVistaPrevia('#adminProductPreview','#adminProductPreviewEmpty');cargarCatalogo();};
$('#adminProviderForm').onsubmit=async event=>{event.preventDefault();const valor=id=>$('#'+id).value.trim();const {error}=await supabaseClient.rpc('guardar_proveedor_personal',{p_id:null,p_razon_social:valor('providerName'),p_documento:valor('providerDocument')||null,p_contacto_nombre:null,p_correo:valor('providerEmail')||null,p_telefono:valor('providerPhone')||null,p_direccion:null,p_notas:null});if(error)return informar(error.message);informar('Proveedor guardado.');event.target.reset();cargarOpciones();};
$('#adminLotForm').onsubmit=async event=>{event.preventDefault();const valor=id=>$('#'+id).value.trim(),estado=valor('lotStatus');const {error}=await supabaseClient.rpc('registrar_lote_personal',{p_id_producto:Number(valor('lotProduct')),p_id_proveedor:valor('lotProvider')?Number(valor('lotProvider')):null,p_codigo_lote:valor('lotCode'),p_cantidad:Number(valor('lotQuantity')),p_costo_unitario:valor('lotCost')?Number(valor('lotCost')):null,p_fecha_vencimiento:valor('lotExpiry')||null,p_estado:estado,p_motivo_danio:estado==='daniado'?valor('lotNote'):null,p_observacion:estado!=='daniado'?valor('lotNote'):null});if(error)return informar(error.message);informar('Lote registrado.');event.target.reset();cargarReportes();};
$('#adminOfferForm').onsubmit=async event=>{event.preventDefault();const valor=id=>$('#'+id).value.trim(),superOferta=$('#offerSuperSale').checked,liquidacion=$('#offerClearance').checked;const {data,error}=await supabaseClient.rpc('guardar_oferta_personal',{p_id_producto:Number(valor('offerProduct')),p_nombre:valor('offerName'),p_precio_oferta:Number(valor('offerPrice')),p_inicia_en:new Date(valor('offerStart')).toISOString(),p_termina_en:valor('offerEnd')?new Date(valor('offerEnd')).toISOString():null});if(error)return informar(error.message);if(superOferta||liquidacion){const {error:errorMarca}=await supabaseClient.rpc('marcar_oferta_especial_jefe',{p_id_oferta:Number(data),p_super_oferta:superOferta,p_liquidacion_stock:liquidacion});if(errorMarca){informar(`Oferta guardada, pero no se pudo activar el aviso: ${errorMarca.message}`);event.target.reset();cargarOfertas();return;}}informar('Oferta guardada.');event.target.reset();cargarOfertas();};
$('#adminStaffForm').onsubmit=async event=>{event.preventDefault();const id=$('#staffUserId').value;if(!id&&!contrasenaEmpleadoFuerte($('#newStaffPassword').value)){informar('La contraseña inicial debe tener al menos 10 caracteres, una mayúscula, una minúscula, un número y un símbolo (@$!%*#?&.).');$('#newStaffPassword').focus();return;}const datos={nombres:$('#newStaffNames').value.trim(),apellidos:$('#newStaffLastNames').value.trim(),correo:$('#newStaffEmail').value.trim().toLowerCase()};try{const data=await llamarGestionPersonal(id?'actualizar':'registrar_empleado',id?{...datos,id_usuario:id}:{...datos,contrasena:$('#newStaffPassword').value});informar(id?'Datos del personal actualizados.':`Empleado registrado: ${data.correo}. Entrégale su contraseña inicial de forma privada.`);limpiarFormularioPersonal();cargarPersonal();}catch(error){informar(error.message);}};
$('#adminRefreshReports').onclick=cargarReportes;$('#adminRefreshCatalog').onclick=cargarCatalogo;$('#adminRefreshMovements').onclick=cargarMovimientos;$('#adminRefreshStaff').onclick=cargarPersonal;$('#staffCancelEdit').onclick=limpiarFormularioPersonal;
$('#adminProductImage').addEventListener('input',event=>mostrarVistaPrevia('#adminProductPreview','#adminProductPreviewEmpty',event.target.value.trim()));
$('#offerProduct').addEventListener('change',event=>mostrarVistaPrevia('#offerProductPreview','#offerProductPreviewEmpty',imagenProducto(event.target.value)));
$('#productSearch').addEventListener('input',renderizarCatalogo);$('#productCategoryFilter').addEventListener('change',renderizarCatalogo);
$('#inventorySearch').addEventListener('input',renderizarInventario);$('#inventoryStatusFilter').addEventListener('change',renderizarInventario);
$('#offerSearch').addEventListener('input',renderizarOfertas);$('#offerStatusFilter').addEventListener('change',renderizarOfertas);
$('#staffSearch').addEventListener('input',renderizarPersonal);$('#staffStatusFilter').addEventListener('change',renderizarPersonal);
const parametrosRecuperacion=new URLSearchParams(window.location.search);
const errorRecuperacion=parametrosRecuperacion.get('error_code');
const esEnlaceRecuperacion=/[?&]code=|type=recovery/.test(`${window.location.search}${window.location.hash}`);
if(errorRecuperacion){
  try{localStorage.removeItem('bbAdminPasswordRecoveryRequestedAt');}catch{}
  const mensaje=errorRecuperacion==='otp_expired'
    ? 'El enlace venció o ya fue utilizado. Solicita otro y abre únicamente el correo más reciente.'
    : 'No se pudo validar el enlace. Solicita uno nuevo para cambiar la contraseña.';
  window.history.replaceState({},document.title,window.location.pathname);
  mostrarAcceso(mensaje);
}else if(esEnlaceRecuperacion){
  mostrarFormularioRecuperacion();
  supabaseClient.auth.getSession().then(({data})=>{
    $('#adminLoginStatus').textContent=data?.session
      ? 'Enlace verificado. Crea tu nueva contraseña.'
      : 'Validando el enlace de recuperación…';
  }).catch(()=>{});
}else{
  validarSesion();
}
async function cargarPedidosAdmin(){
  const lista=$('#adminOrdersList'); if(!lista) return; lista.textContent='Cargando pedidos…';
  const {data,error}=await supabaseClient.rpc('bb_admin_listar_pedidos');
  if(error||!data?.ok){lista.textContent=error?.message||data?.error||'No se pudieron cargar los pedidos.';return;}
  const pedidos=data.pedidos||[];
  window.pedidosData=pedidos;
  const filtroEstado=$('#orderStatusFilter')?.value||'';
  const busqueda=($('#orderSearch')?.value||'').toLowerCase();
  const filtrados=pedidos.filter(p=>{
    if(filtroEstado&&p.estado!==filtroEstado) return false;
    if(busqueda&&!p.numero.toLowerCase().includes(busqueda)&&!String(p.correo_cliente||'').toLowerCase().includes(busqueda)) return false;
    return true;
  });
  if(!filtrados.length){lista.innerHTML='<tr><td colspan="7" style="text-align:center;padding:20px;color:var(--muted)">Sin pedidos</td></tr>';return;}
  lista.innerHTML=filtrados.map(p=>`<tr>
    <td><strong>${escapar(p.numero)}</strong><br><small>${new Date(p.creado_en).toLocaleString('es-PE')}</small></td>
    <td>${escapar(p.correo_cliente)}</td>
    <td>S/ ${Number(p.total).toFixed(2)}</td>
    <td><select class="admin-status-select" data-id="${p.id}" data-numero="${escapar(p.numero)}" aria-label="Estado del pedido ${escapar(p.numero)}">
      <option value="pendiente" ${p.estado==='pendiente'?'selected':''}>Pendiente</option>
      <option value="confirmado" ${p.estado==='confirmado'?'selected':''}>Confirmado</option>
      <option value="preparando" ${p.estado==='preparando'?'selected':''}>Preparando</option>
      <option value="enviado" ${p.estado==='enviado'?'selected':''}>Enviado</option>
      <option value="entregado" ${p.estado==='entregado'?'selected':''}>Entregado</option>
      <option value="cancelado" ${p.estado==='cancelado'?'selected':''}>Cancelado</option>
    </select></td>
    <td>${escapar(p.estado_pago)}</td>
    <td>${p.tracking_number?`${escapar(p.carrier||'')} ${escapar(p.tracking_number)}`:'—'}</td>
    <td class="actions">
      <button class="btn secondary" type="button" data-edit-order="${p.id}" data-numero="${escapar(p.numero)}" data-estado="${escapar(p.estado)}" data-tracking="${escapar(p.tracking_number||'')}" data-carrier="${escapar(p.carrier||'')}" data-url="${escapar(p.tracking_url||'')}">Editar</button>
      <button class="btn secondary" type="button" data-logs-order="${p.id}" data-numero="${escapar(p.numero)}">Historial</button>
    </td>
  </tr>`).join('');
  lista.querySelectorAll('.admin-status-select').forEach(sel=>sel.addEventListener('change',()=>cambiarEstadoRapido(sel)));
  lista.querySelectorAll('[data-edit-order]').forEach(b=>b.addEventListener('click',()=>abrirEditorPedido(
    b.dataset.editOrder,b.dataset.numero,b.dataset.estado,b.dataset.tracking,b.dataset.carrier,b.dataset.url
  )));
  lista.querySelectorAll('[data-logs-order]').forEach(b=>b.addEventListener('click',()=>verLogsPedido(b.dataset.logsOrder,b.dataset.numero)));
}
async function abrirEditorPedido(id,numero,estadoActual,tracking,carrier,url){
  document.querySelector('#orderStatusId').value=id;
  document.querySelector('#orderStatusTitle').textContent='Editar pedido: '+numero;
  document.querySelector('#orderStatusDescription').textContent='Cambia el estado y agrega datos de seguimiento.';
  document.querySelector('#orderStatusSelect').value=estadoActual||'pendiente';
  document.querySelector('#orderTrackingNumber').value=tracking||'';
  document.querySelector('#orderCarrier').value=carrier||'';
  document.querySelector('#orderTrackingUrl').value=url||'';
  document.querySelector('#orderStatusMotivo').value='';
  document.querySelector('#orderStatusFormStatus').textContent='';
  const d=document.querySelector('#orderStatusDialog'); if(d) d.showModal();
}
async function cambiarEstadoRapido(select){
  const id=select.dataset.id;
  const numero=select.dataset.numero;
  const nuevoEstado=select.value;
  const {data,error}=await supabaseClient.rpc('bb_admin_cambiar_estado_pedido',{p_pedido_id:id,p_nuevo_estado:nuevoEstado});
  if(error||!data?.ok){
    alert(error?.message||data?.error||'Error al cambiar estado');
    cargarPedidosAdmin();
    return;
  }
  // Si es "enviado", abrir editor para agregar tracking
  if(nuevoEstado==='enviado'){
    abrirEditorPedido(id,numero,nuevoEstado,'','','');
  } else {
    cargarPedidosAdmin();
  }
}
async function verLogsPedido(id,numero){
  const {data,error}=await supabaseClient.rpc('bb_admin_listar_logs_pedido',{p_pedido_id:id});
  if(error||!data?.ok){alert(error?.message||data?.error||'Error');return;}
  const logs=data.logs||[];
  if(!logs.length){document.querySelector('#orderLogsBody').textContent='Sin historial de cambios.';}
  else{
    document.querySelector('#orderLogsBody').innerHTML=logs.map(l=>`<div style="padding:8px 0;border-bottom:1px solid #eee"><strong>${escapar(l.estado_anterior||'')} → ${escapar(l.estado_nuevo||'')}</strong><br><small>${new Date(l.creado_en).toLocaleString('es-PE')}</small>${l.motivo?`<br><em>${escapar(l.motivo)}</em>`:''}${l.tracking_number?`<br>Tracking: ${escapar(l.carrier||'')} ${escapar(l.tracking_number)}`:''}</div>`).join('');
  }
  document.querySelector('#orderLogsTitle').textContent='Historial: '+numero;
  const d=document.querySelector('#orderLogsDialog'); if(d) d.showModal();
}
document.querySelector('#orderStatusForm')?.addEventListener('submit',async function(e){
  e.preventDefault();
  const id=document.querySelector('#orderStatusId').value;
  const estado=document.querySelector('#orderStatusSelect').value;
  const tracking=document.querySelector('#orderTrackingNumber').value.trim()||null;
  const carrier=document.querySelector('#orderCarrier').value.trim()||null;
  const url=document.querySelector('#orderTrackingUrl').value.trim()||null;
  const motivo=document.querySelector('#orderStatusMotivo').value.trim()||null;
  const status=document.querySelector('#orderStatusFormStatus');
  status.textContent='Guardando...';
  const {data,error}=await supabaseClient.rpc('bb_admin_cambiar_estado_pedido',{p_pedido_id:id,p_nuevo_estado:estado,p_tracking_number:tracking,p_carrier:carrier,p_tracking_url:url,p_motivo:motivo});
  if(error||!data?.ok){status.textContent=error?.message||data?.error||'Error al cambiar estado';return;}
  if(data.sin_cambios){status.textContent='Sin cambios';setTimeout(()=>document.querySelector('#orderStatusDialog')?.close(),800);return;}
  status.textContent=`Estado cambiado: ${data.estado_anterior} â†’ ${data.estado_nuevo}`;
  setTimeout(()=>{document.querySelector('#orderStatusDialog')?.close();cargarPedidosAdmin();},1000);
});
document.querySelector('#orderStatusCancel')?.addEventListener('click',()=>document.querySelector('#orderStatusDialog')?.close());
document.querySelector('#orderStatusCancel2')?.addEventListener('click',()=>document.querySelector('#orderStatusDialog')?.close());
document.querySelector('#orderLogsCancel')?.addEventListener('click',()=>document.querySelector('#orderLogsDialog')?.close());
document.querySelector('#orderLogsOk')?.addEventListener('click',()=>document.querySelector('#orderLogsDialog')?.close());

$('#refreshOrders')?.addEventListener('click',cargarPedidosAdmin);
$('#orderStatusFilter')?.addEventListener('change',cargarPedidosAdmin);
$('#orderSearch')?.addEventListener('input',cargarPedidosAdmin);

$('#adminChangePassword')?.addEventListener('click',function(){
  const d=document.querySelector('#adminChangePasswordDialog');
  if(d) d.showModal();
  document.querySelector('#adminPasswordReauthField').hidden=true;
  document.querySelector('#adminPasswordReauthCode').value='';
  const s=document.querySelector('#adminChangePasswordStatus'); if(s) s.textContent='';
});
function cerrarDialogoCambioContrasena(){const d=document.querySelector('#adminChangePasswordDialog'); if(d) d.close();}
document.querySelector('#adminChangePasswordCancel')?.addEventListener('click',cerrarDialogoCambioContrasena);
document.querySelector('#adminChangePasswordCancel2')?.addEventListener('click',cerrarDialogoCambioContrasena);
document.querySelector('#adminChangePasswordForm')?.addEventListener('submit',async function(e){
  e.preventDefault();
  const status=document.querySelector('#adminChangePasswordStatus');
  const nueva=document.querySelector('#adminNewPasswordValue').value;
  const confirmar=document.querySelector('#adminConfirmPasswordValue').value;
  const codigo=document.querySelector('#adminPasswordReauthCode').value.trim();
  const campoCodigo=document.querySelector('#adminPasswordReauthField');
  if(nueva.length<10){status.textContent='La contraseña debe tener al menos 10 caracteres.';return;}
  if(nueva!==confirmar){status.textContent='Las contraseñas no coinciden.';return;}
  if(!campoCodigo.hidden&&!codigo){status.textContent='Escribe el código que enviamos a tu correo.';return;}
  status.textContent='Guardando...';
  let r=await supabaseClient.auth.updateUser(codigo?{password:nueva,nonce:codigo}:{password:nueva});
  if(r.error?.code==='reauthentication_needed'&&!codigo){
    if(typeof supabaseClient.auth.reauthenticate!=='function'){
      status.textContent='Tu sesión necesita una verificación adicional. Cierra sesión, vuelve a entrar y cambia la contraseña, o usa “¿Olvidaste tu contraseña?” para restablecerla por correo.';
      return;
    }
    const reautenticacion=await supabaseClient.auth.reauthenticate();
    if(reautenticacion.error){status.textContent='No se pudo verificar tu sesión: '+reautenticacion.error.message;return;}
    campoCodigo.hidden=false;
    document.querySelector('#adminPasswordReauthCode').focus();
    status.textContent='Te enviamos un código de seguridad. Escríbelo para confirmar el cambio.';
    return;
  }
  if(r.error){status.textContent='No se pudo cambiar: '+r.error.message;return;}
  status.textContent='Contraseña actualizada correctamente.';
  setTimeout(function(){cerrarDialogoCambioContrasena();document.querySelector('#adminNewPasswordValue').value='';document.querySelector('#adminConfirmPasswordValue').value='';document.querySelector('#adminPasswordReauthCode').value='';campoCodigo.hidden=true;},1200);
});

async function exportarPedidos() {
  if (typeof XLSX === 'undefined') { alert('No se pudo cargar el modulo de exportacion Excel.'); return; }
  const pedidos = window.pedidosData || [];
  if (!pedidos.length) { alert('No hay pedidos para exportar. Actualiza la lista primero.'); return; }
  const filtroEstado = (document.querySelector('#orderStatusFilter') && document.querySelector('#orderStatusFilter').value) || '';
  const busqueda = ((document.querySelector('#orderSearch') && document.querySelector('#orderSearch').value) || '').trim().toLowerCase();
  const filtrados = pedidos.filter(function(p) {
    if (filtroEstado && p.estado !== filtroEstado) return false;
    if (busqueda && !p.numero.toLowerCase().includes(busqueda) && !String(p.correo_cliente||'').toLowerCase().includes(busqueda)) return false;
    return true;
  });
  if (!filtrados.length) { alert('No hay datos para exportar con los filtros actuales.'); return; }

  const hoy = new Date().toISOString().slice(0,10);
  const libro = XLSX.utils.book_new();
  const encabezados = ['N Pedido','Cliente','Correo','Total (S/)','Estado','Estado de pago','Metodo de pago','Tracking','Transportista','Fecha creacion','Fecha actualizacion'];
  const matriz = [
    ['BYTE BAY - Reporte de pedidos'],
    ['Periodo: todos - Filtro estado: ' + (filtroEstado || 'todos') + ' - Busqueda: ' + (busqueda || 'ninguna')],
    ['Generado: ' + new Date().toLocaleString('es-PE') + ' - Byte Bay'],
    [],
    encabezados
  ];
  filtrados.forEach(function(p) {
    matriz.push([
      p.numero,
      p.correo_cliente,
      p.correo_cliente,
      Number(p.total),
      (p.estado||'').toUpperCase(),
      (p.estado_pago||'').toUpperCase(),
      p.metodo_pago,
      p.tracking_number || '---',
      p.carrier || '---',
      new Date(p.creado_en).toLocaleString('es-PE'),
      new Date(p.actualizado_en).toLocaleString('es-PE')
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(matriz);
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: encabezados.length - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: encabezados.length - 1 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: encabezados.length - 1 } }
  ];
  ws['!cols'] = [
    { wch: 20 }, { wch: 28 }, { wch: 30 }, { wch: 12 }, { wch: 14 },
    { wch: 16 }, { wch: 16 }, { wch: 20 }, { wch: 16 }, { wch: 22 }, { wch: 22 }
  ];
  ws['!autofilter'] = {
    ref: XLSX.utils.encode_range({ s: { r: 4, c: 0 }, e: { r: 4 + filtrados.length, c: encabezados.length - 1 } })
  };

  for (let fila = 5; fila < 5 + filtrados.length; fila++) {
    const celda = XLSX.utils.encode_cell({ r: fila, c: 3 });
    if (ws[celda] && typeof ws[celda].v === 'number') ws[celda].z = '"S/ "#,##0.00';
  }

  XLSX.utils.book_append_sheet(libro, ws, 'Pedidos');

  const estados = {};
  filtrados.forEach(function(p) { estados[p.estado] = (estados[p.estado] || 0) + 1; });
  const totalMonto = filtrados.reduce(function(s, p) { return s + Number(p.total); }, 0);
  const wsResumen = XLSX.utils.aoa_to_sheet([
    ['BYTE BAY - Resumen de pedidos'],
    ['Generado: ' + new Date().toLocaleString('es-PE')],
    [],
    ['Indicador', 'Valor'],
    ['Total de pedidos', filtrados.length],
    ['Monto total', totalMonto],
    ...Object.entries(estados).map(function(e) { return ['Pedidos ' + e[0], e[1]]; }),
    ['Pedidos con tracking', filtrados.filter(function(p) { return p.tracking_number; }).length],
    ['Pedidos cancelados', filtrados.filter(function(p) { return p.estado === 'cancelado'; }).length]
  ]);
  wsResumen['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: 1 } }
  ];
  wsResumen['!cols'] = [{ wch: 32 }, { wch: 16 }];
  const celdaMonto = XLSX.utils.encode_cell({ r: 5, c: 1 });
  if (wsResumen[celdaMonto]) wsResumen[celdaMonto].z = '"S/ "#,##0.00';
  XLSX.utils.book_append_sheet(libro, wsResumen, 'Resumen');

  XLSX.writeFile(libro, 'pedidos-byte-bay-' + hoy + '.xlsx');
  alert('Archivo pedidos-byte-bay-' + hoy + '.xlsx generado correctamente.');
}
document.querySelector('#exportOrders')?.addEventListener('click', exportarPedidos);
async function cargarRolesRBAC(){
  const modList=document.querySelector('#adminModulesList');
  const roleSel=document.querySelector('#roleSelector');
  const matrix=document.querySelector('#permissionMatrix');
  if(!modList||!roleSel||!matrix) return;
  modList.textContent='Cargando...';
  const [{data:mods},{data:roles}] = await Promise.all([
    supabaseClient.from('system_modules').select('*').order('nombre'),
    supabaseClient.from('roles').select('*').order('nombre')
  ]);
  const modules=mods||[];
  const rolesList=roles||[];
  modList.innerHTML=modules.map(m=>`<div class="admin-list-item"><div><strong>${escapar(m.nombre)}</strong><span>${escapar(m.clave)}</span></div></div>`).join('')||'Sin módulos';
  roleSel.innerHTML=rolesList.map(r=>`<option value="${r.id}">${escapar(r.nombre)}</option>`).join('');
  async function renderMatrix(){
    const rid=roleSel.value;
    if(!rid){matrix.innerHTML='';return;}
    const {data:perms}=await supabaseClient.from('role_permissions').select('*').eq('id_rol',rid);
    const byMod=new Map((perms||[]).map(p=>[p.id_modulo,p]));
    matrix.innerHTML=modules.map(m=>{
      const p=byMod.get(m.id)||{};
      return `<div class="admin-list-item">
        <div><strong>${escapar(m.nombre)}</strong></div>
        <div class="rbac-switches">
          <label><input type="checkbox" data-mod="${m.id}" data-perm="ver" ${p.puede_ver?'checked':''}> Ver</label>
          <label><input type="checkbox" data-mod="${m.id}" data-perm="crear" ${p.puede_crear?'checked':''}> Crear</label>
          <label><input type="checkbox" data-mod="${m.id}" data-perm="editar" ${p.puede_editar?'checked':''}> Editar</label>
          <label><input type="checkbox" data-mod="${m.id}" data-perm="eliminar" ${p.puede_eliminar?'checked':''}> Eliminar</label>
        </div>
      </div>`;
    }).join('');
  }
  roleSel.onchange=renderMatrix;
  await renderMatrix();
  document.querySelector('#savePermissions').onclick=async()=>{
    const rid=roleSel.value;
    if(!rid) return;
    const checks=matrix.querySelectorAll('input[type="checkbox"]');
    const byMod=new Map();
    checks.forEach(c=>{
      const mid=c.dataset.mod;
      if(!byMod.has(mid)) byMod.set(mid,{id_rol:rid,id_modulo:mid,puede_ver:false,puede_crear:false,puede_editar:false,puede_eliminar:false});
      const perm=c.dataset.perm;
      const key = perm==='ver'?'puede_ver':perm==='crear'?'puede_crear':perm==='editar'?'puede_editar':'puede_eliminar';
      byMod.get(mid)[key]=c.checked;
    });
    for(const [mid,v] of byMod){
      await supabaseClient.from('role_permissions').upsert(v,{onConflict:'id_rol,id_modulo'});
    }
    informar('Permisos guardados.');
  };
}
document.querySelector('#adminModuleForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const clave=document.querySelector('#moduleKey').value.trim();
  const nombre=document.querySelector('#moduleName').value.trim();
  const desc=document.querySelector('#moduleDesc').value.trim();
  const {error}=await supabaseClient.from('system_modules').upsert({clave,nombre,descripcion:desc,activo:true},{onConflict:'clave'});
  if(error) return informar(error.message);
  informar('Módulo guardado.');
  e.target.reset();
  cargarRolesRBAC();
});
document.querySelector('#adminRoleForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const nombre=document.querySelector('#roleName').value.trim();
  const desc=document.querySelector('#roleDesc').value.trim();
  const {error}=await supabaseClient.from('roles').upsert({nombre,descripcion:desc,activo:true},{onConflict:'nombre'});
  if(error) return informar(error.message);
  informar('Rol guardado.');
  e.target.reset();
  cargarRolesRBAC();
});
document.querySelector('#adminRefreshRoles')?.addEventListener('click',cargarRolesRBAC);

let reglasAccesoIP=[],ipActualAcceso='',reglaAccesoEditando=null;
function estadoAcceso(mensaje){const elemento=$('#accessStatus');if(elemento)elemento.textContent=mensaje;}
function reiniciarFormularioAcceso(){
  reglaAccesoEditando=null;
  $('#accessRuleAction').value='permitir';
  $('#accessRuleIp').value='';
  $('#accessRuleDescription').value='';
  $('#accessRuleActive').checked=true;
  const boton=$('#accessSaveRule');
  if(boton)boton.textContent='Guardar regla';
}
function renderizarReglasAcceso(){
  const lista=$('#accessRulesList');
  if(!lista)return;
  lista.innerHTML=reglasAccesoIP.length?reglasAccesoIP.map(regla=>`
    <article class="admin-list-item">
      <div><strong>${regla.accion==='permitir'?'Permitir':'Denegar'} ${escapar(regla.ip_red)}</strong><span>${escapar(regla.descripcion||'Sin descripción')} · ${regla.activo?'Activa':'Inactiva'}</span></div>
      <div class="admin-actions">
        <button class="btn secondary" type="button" data-editar-regla="${regla.id}">Editar</button>
        <button class="btn secondary" type="button" data-toggle-regla="${regla.id}">${regla.activo?'Desactivar':'Activar'}</button>
        <button class="icon-btn" type="button" data-eliminar-regla="${regla.id}" aria-label="Eliminar regla">×</button>
      </div>
    </article>`).join(''):'Sin reglas guardadas. El modo abierto no bloquea a nadie.';
  lista.querySelectorAll('[data-editar-regla]').forEach(boton=>boton.onclick=()=>{
    const regla=reglasAccesoIP.find(r=>r.id===Number(boton.dataset.editarRegla));
    if(!regla)return;
    reglaAccesoEditando=regla.id;
    $('#accessRuleAction').value=regla.accion;
    $('#accessRuleIp').value=regla.ip_red.includes('/')?regla.ip_red.split('/')[0]:regla.ip_red;
    $('#accessRuleDescription').value=regla.descripcion||'';
    $('#accessRuleActive').checked=Boolean(regla.activo);
    $('#accessSaveRule').textContent='Actualizar regla';
    $('#accessRuleIp').focus();
  });
  lista.querySelectorAll('[data-toggle-regla]').forEach(boton=>boton.onclick=async()=>{
    const regla=reglasAccesoIP.find(r=>r.id===Number(boton.dataset.toggleRegla));
    if(!regla)return;
    const {error}=await supabaseClient.rpc('bb_admin_ip_guardar_regla',{
      p_id:regla.id,p_accion:regla.accion,p_ip_red:regla.ip_red,
      p_descripcion:regla.descripcion||null,p_activo:!regla.activo
    });
    if(error)return estadoAcceso(error.message);
    estadoAcceso(regla.activo?'Regla desactivada.':'Regla activada.');
    cargarAccesosIP();
  });
  lista.querySelectorAll('[data-eliminar-regla]').forEach(boton=>boton.onclick=async()=>{
    const id=Number(boton.dataset.eliminarRegla);
    if(!window.confirm('¿Eliminar esta regla de acceso?'))return;
    const {error}=await supabaseClient.rpc('bb_admin_ip_eliminar_regla',{p_id:id});
    if(error)return estadoAcceso(error.message);
    estadoAcceso('Regla eliminada.');
    if(reglaAccesoEditando===id)reiniciarFormularioAcceso();
    cargarAccesosIP();
  });
}
async function cargarAccesosIP(){
  if(rolPersonal!=='jefe')return;
  const {data,error}=await supabaseClient.rpc('bb_admin_ip_estado');
  if(error){estadoAcceso('No se pudo cargar el estado de accesos: '+error.message);return;}
  ipActualAcceso=data?.ip_actual||'';
  $('#accessCurrentIp').textContent=ipActualAcceso?`IP actual: ${ipActualAcceso}`:'IP actual: no disponible';
  $('#accessDecision').textContent=data?.ip_permitida?'Regla activa: esta IP puede entrar':'Regla activa: esta IP está bloqueada';
  $('#accessMode').value=data?.modo||'abierto';
  $('#accessMessage').value=data?.mensaje||'';
  reglasAccesoIP=Array.isArray(data?.reglas)?data.reglas:[];
  renderizarReglasAcceso();
}
$('#adminRefreshAccess')?.addEventListener('click',cargarAccesosIP);
$('#accessSaveConfig')?.addEventListener('click',async()=>{
  estadoAcceso('Guardando modo…');
  const {error}=await supabaseClient.rpc('bb_admin_ip_guardar_config',{
    p_modo:$('#accessMode').value,
    p_mensaje:$('#accessMessage').value.trim()||null
  });
  if(error)return estadoAcceso(error.message);
  estadoAcceso('Modo guardado.');
  cargarAccesosIP();
});
$('#accessUseMyIp')?.addEventListener('click',()=>{
  if(!ipActualAcceso){estadoAcceso('No se pudo determinar la IP actual.');return;}
  const sufijo=ipActualAcceso.includes(':')?'/128':'/32';
  $('#accessRuleAction').value='permitir';
  $('#accessRuleIp').value=ipActualAcceso+sufijo;
  estadoAcceso('IP actual cargada en el formulario.');
});
$('#accessSaveRule')?.addEventListener('click',async()=>{
  const ip=$('#accessRuleIp').value.trim();
  if(!ip){estadoAcceso('Escribe una IP o red CIDR.');return;}
  estadoAcceso('Guardando regla…');
  const {error}=await supabaseClient.rpc('bb_admin_ip_guardar_regla',{
    p_id:reglaAccesoEditando,
    p_accion:$('#accessRuleAction').value,
    p_ip_red:ip,
    p_descripcion:$('#accessRuleDescription').value.trim()||null,
    p_activo:$('#accessRuleActive').checked
  });
  if(error)return estadoAcceso(error.message);
  estadoAcceso('Regla guardada.');
  reiniciarFormularioAcceso();
  cargarAccesosIP();
});

function estadoBaneo(mensaje){const elemento=$('#banStatus');if(elemento)elemento.textContent=mensaje;}
function fechaVisitante(valor){if(!valor)return '-';const fecha=new Date(valor);return Number.isNaN(fecha.getTime())?String(valor):fecha.toLocaleString('es-PE');}
function visitanteCorto(id){const texto=String(id||'');return texto.length>18?texto.slice(0,18)+'…':texto;}
const ETIQUETAS_EVENTO={page_view:'Página vista',search:'Búsqueda',product_view:'Producto visto',login:'Ingreso',checkout:'Checkout',reclamo:'Reclamo'};

function renderizarResumenVisitantes(resumen={}){
  const numero=valor=>Number(valor||0).toLocaleString('es-PE');
  $('#visitorVisitsToday').textContent=numero(resumen.visitas_hoy);
  $('#visitorVisitorsToday').textContent=numero(resumen.visitantes_hoy);
  $('#visitorSearchesToday').textContent=numero(resumen.busquedas_hoy);
  $('#visitorOnline').textContent=numero(resumen.en_linea);
}

function estadoBaneoMasivo(texto){const aviso=$('#visitorBulkStatus');if(aviso)aviso.textContent=texto||'';}
function actualizarConteoSeleccion(){
  const conteo=$('#visitorSelectedCount');
  if(conteo)conteo.textContent=`${visitantesSeleccionados.size} seleccionados`;
  const todos=$('#visitorSelectAll');
  if(todos){
    const total=visitantesRegistrados.length;
    todos.checked=total>0&&visitantesSeleccionados.size===total;
    todos.indeterminate=visitantesSeleccionados.size>0&&visitantesSeleccionados.size<total;
  }
}
function renderizarVisitantes(){
  const lista=$('#visitorList');
  if(!lista)return;
  const visibles=new Set(visitantesRegistrados.map(item=>String(item.visitor_id)));
  visitantesSeleccionados=new Set([...visitantesSeleccionados].filter(id=>visibles.has(id)));
  lista.innerHTML=visitantesRegistrados.length?visitantesRegistrados.map(visitante=>`
    <article class="admin-list-item">
      <label class="visitor-select"><input type="checkbox" data-seleccionar-visitor="${escapar(visitante.visitor_id)}" aria-label="Seleccionar visitante ${escapar(visitanteCorto(visitante.visitor_id))}"></label>
      <div><strong>${escapar(visitanteCorto(visitante.visitor_id))}${visitante.baneado?' · Baneado':''}</strong><span>${escapar(visitante.ip_red||'IP no disponible')} · ${Number(visitante.eventos||0)} eventos · ${Number(visitante.busquedas||0)} búsquedas · ${escapar(fechaVisitante(visitante.ultima))}</span></div>
      <div class="admin-actions"><button class="btn secondary" type="button" data-ver-visitante="${escapar(visitante.visitor_id)}">Ver detalle</button></div>
    </article>`).join(''):'No hay visitantes registrados todavía.';
  lista.querySelectorAll('[data-seleccionar-visitor]').forEach(casilla=>{
    const id=String(casilla.dataset.seleccionarVisitor);
    casilla.checked=visitantesSeleccionados.has(id);
    casilla.onchange=()=>{
      if(casilla.checked)visitantesSeleccionados.add(id);
      else visitantesSeleccionados.delete(id);
      actualizarConteoSeleccion();
    };
  });
  lista.querySelectorAll('[data-ver-visitante]').forEach(boton=>boton.onclick=()=>verVisitante(boton.dataset.verVisitante));
  actualizarConteoSeleccion();
}

async function verVisitante(id){
  visitanteSeleccionado=String(id||'');
  if(!visitanteSeleccionado)return;
  $('#visitorDetailTitle').textContent=`Visitante ${visitanteCorto(visitanteSeleccionado)}`;
  $('#visitorEvents').textContent='Cargando actividad…';
  const {data,error}=await supabaseClient.rpc('bb_admin_visitante_detalle',{p_visitor_id:visitanteSeleccionado});
  if(error){$('#visitorEvents').textContent='No se pudo cargar el detalle: '+error.message;return;}
  const eventos=Array.isArray(data?.eventos)?data.eventos:[];
  $('#visitorEvents').innerHTML=eventos.length?eventos.map(evento=>`
    <article class="admin-list-item">
      <div><strong>${escapar(ETIQUETAS_EVENTO[evento.evento]||evento.evento)}</strong><span>${escapar(evento.ruta||'Sin ruta')}${evento.busqueda?' · búsqueda: '+escapar(evento.busqueda):''}${evento.producto_id?' · producto '+escapar(evento.producto_id):''}${evento.correo?' · cuenta '+escapar(evento.correo):''}</span></div>
      <span>${escapar(fechaVisitante(evento.creado_en))}</span>
    </article>`).join(''):'Este visitante no tiene eventos registrados.';
}

function clasificarBaneo(baneo,ahora=Date.now(),dias=7){
  const permanente=!baneo.expira_en;
  const fecha=permanente?null:new Date(baneo.expira_en).getTime();
  const expirado=Number.isFinite(fecha)&&fecha<=ahora;
  const proximo=Number.isFinite(fecha)&&fecha>ahora&&fecha-ahora<=dias*86400000;
  if(expirado)return{permanente:false,expirado,proximo:false,estado:'expirado',texto:'Expirado'};
  if(!baneo.activo)return{permanente,expirado,proximo,estado:'inactivo',texto:'Inactivo'};
  if(permanente)return{permanente:true,expirado,proximo:false,estado:'permanente',texto:'Permanente'};
  if(proximo)return{permanente:false,expirado,proximo:true,estado:'proximo',texto:'Por expirar'};
  return{permanente:false,expirado,proximo:false,estado:'temporal',texto:'Temporal'};
}
function baneosFiltrados(){
  const texto=($('#banSearch')?.value||'').trim().toLowerCase();
  const estado=$('#banStateFilter')?.value||'todos';
  const tipo=$('#banTypeFilter')?.value||'todos';
  const dias=Number($('#banSoonWindow')?.value||7);
  const ahora=Date.now();
  return baneosRegistrados.filter(baneo=>{
    if(tipo!=='todos'&&baneo.tipo!==tipo)return false;
    if(texto&&!`${baneo.tipo} ${baneo.etiqueta||''} ${baneo.valor||''} ${baneo.motivo||''}`.toLowerCase().includes(texto))return false;
    const clase=clasificarBaneo(baneo,ahora,dias);
    if(estado==='activos'&&(!baneo.activo||clase.expirado))return false;
    if(estado==='permanentes'&&!clase.permanente)return false;
    if(estado==='temporales'&&(clase.permanente||clase.expirado))return false;
    if(estado==='por_expirar'&&!clase.proximo)return false;
    if(estado==='expirados'&&!clase.expirado)return false;
    if(estado==='inactivos'&&baneo.activo)return false;
    return true;
  });
}
function renderizarBaneos(){
  const lista=$('#banList');
  if(!lista)return;
  const filtrados=baneosFiltrados();
  const conteo=$('#banFilterCount');
  if(conteo){
    const ahora=Date.now(),dias=Number($('#banSoonWindow')?.value||7);
    const clases=baneosRegistrados.map(baneo=>({baneo,clase:clasificarBaneo(baneo,ahora,dias)}));
    const activos=clases.filter(item=>item.baneo.activo&&!item.clase.expirado).length;
    const permanentes=clases.filter(item=>item.clase.permanente).length;
    const porExpirar=clases.filter(item=>item.clase.proximo).length;
    const expirados=clases.filter(item=>item.clase.expirado).length;
    const plural=(cantidad,singular,plural)=>`${cantidad} ${cantidad===1?singular:plural}`;
    conteo.textContent=`${filtrados.length} de ${baneosRegistrados.length} ${baneosRegistrados.length===1?'baneo':'baneos'} · ${plural(activos,'activo','activos')} · ${plural(permanentes,'permanente','permanentes')} · ${porExpirar} por expirar · ${plural(expirados,'expirado','expirados')}`;
  }
  lista.innerHTML=filtrados.length?filtrados.map(baneo=>{
    const clase=clasificarBaneo(baneo);
    return`
    <article class="admin-list-item">
      <div><strong>${escapar(baneo.tipo)} · ${escapar(baneo.etiqueta)}</strong>
        <div class="ban-item-meta"><span class="ban-badge ban-badge--${clase.estado}">${clase.texto}</span><span>${escapar(baneo.motivo||'Sin motivo')}</span></div>
        <span>Creado ${escapar(fechaVisitante(baneo.creado_en))}${baneo.expira_en?' · expira '+escapar(fechaVisitante(baneo.expira_en)):''}${baneo.actualizado_en?' · actualizado '+escapar(fechaVisitante(baneo.actualizado_en)):''}</span>
      </div>
      <div class="admin-actions">
        ${clase.permanente?'':`<button class="btn secondary" type="button" data-baneo-permanente="${baneo.id}">${baneo.activo?'Hacer permanente':'Hacer permanente y activar'}</button>`}
        <button class="btn secondary" type="button" data-baneo-toggle="${baneo.id}">${baneo.activo?'Desactivar':'Activar'}</button>
        <button class="btn secondary" type="button" data-baneo-eliminar="${baneo.id}">Eliminar</button>
      </div>
    </article>`;
  }).join(''):(baneosRegistrados.length?'No hay baneos con estos filtros.':'No hay baneos guardados.');
  lista.querySelectorAll('[data-baneo-permanente]').forEach(boton=>boton.onclick=async()=>{
    const baneo=baneosRegistrados.find(item=>item.id===Number(boton.dataset.baneoPermanente));
    if(!baneo)return;
    if(!window.confirm('¿Convertir este baneo en permanente? Quedará activo y sin fecha de expiración.'))return;
    const {error}=await supabaseClient.rpc('bb_admin_baneo_guardar',{
      p_id:baneo.id,
      p_tipo:baneo.tipo==='ip'?'ip_hash':baneo.tipo,
      p_valor:baneo.valor,
      p_motivo:baneo.motivo||'Baneo permanente',
      p_activo:true,
      p_expira_en:null
    });
    if(error)return estadoBaneo(error.message);
    estadoBaneo('Baneo permanente actualizado.');
    cargarVisitantes();
  });
  lista.querySelectorAll('[data-baneo-toggle]').forEach(boton=>boton.onclick=async()=>{
    const baneo=baneosRegistrados.find(item=>item.id===Number(boton.dataset.baneoToggle));
    if(!baneo)return;
    const {error}=await supabaseClient.rpc('bb_admin_baneo_estado',{p_id:baneo.id,p_activo:!baneo.activo});
    if(error)return estadoBaneo(error.message);
    estadoBaneo(baneo.activo?'Baneo desactivado.':'Baneo activado.');
    cargarVisitantes();
  });
  lista.querySelectorAll('[data-baneo-eliminar]').forEach(boton=>boton.onclick=async()=>{
    const id=Number(boton.dataset.baneoEliminar);
    if(!window.confirm('¿Eliminar este baneo? El visitante o la IP volverán a tener acceso.'))return;
    const {error}=await supabaseClient.rpc('bb_admin_baneo_eliminar',{p_id:id});
    if(error)return estadoBaneo(error.message);
    estadoBaneo('Baneo eliminado.');
    cargarVisitantes();
  });
}

async function cargarVisitantes(){
  if(rolPersonal!=='jefe')return;
  estadoBaneo('Cargando visitantes…');
  const [resumen,lista,baneos]=await Promise.all([
    supabaseClient.rpc('bb_admin_visitantes_resumen'),
    supabaseClient.rpc('bb_admin_visitantes_listar',{p_buscar:$('#visitorSearch').value.trim()||null,p_limite:100}),
    supabaseClient.rpc('bb_admin_baneos_listar')
  ]);
  const error=resumen.error||lista.error||baneos.error;
  if(error){estadoBaneo('No se pudo cargar la información: '+error.message);return;}
  renderizarResumenVisitantes(resumen.data||{});
  visitantesRegistrados=Array.isArray(lista.data)?lista.data:[];
  baneosRegistrados=Array.isArray(baneos.data)?baneos.data:[];
  renderizarVisitantes();
  renderizarBaneos();
  estadoBaneo('');
}

async function aplicarBaneoMasivo(){
  const accion=$('#visitorBulkAction')?.value||'visitante';
  const motivo=($('#visitorBulkReason')?.value||'').trim()||'Bloqueo masivo desde el panel';
  const seleccionados=visitantesRegistrados.filter(item=>visitantesSeleccionados.has(String(item.visitor_id)));
  if(!seleccionados.length){estadoBaneoMasivo('Selecciona al menos un visitante.');return;}
  let destinos=[],tipo='',etiqueta='',etiquetaSingular='';
  if(accion==='ip_red'){
    destinos=[...new Set(seleccionados.filter(item=>!item.baneado).map(item=>String(item.ip_red||'').trim()).filter(Boolean))];
    tipo='cidr';etiqueta='redes IP';etiquetaSingular='red IP';
  }else if(accion==='cuenta'){
    destinos=[...new Set(seleccionados.map(item=>Number(item.customer_id)).filter(id=>Number.isFinite(id)&&id>0))];
    tipo='cuenta';etiqueta='cuentas';etiquetaSingular='cuenta';
  }else{
    destinos=[...new Set(seleccionados.filter(item=>!item.baneado).map(item=>String(item.visitor_id||'').trim()).filter(Boolean))];
    tipo='visitante';etiqueta='visitantes';etiquetaSingular='visitante';
  }
  if(!destinos.length){
    estadoBaneoMasivo(accion==='cuenta'
      ?'Ningún seleccionado tiene una cuenta asociada.'
      :'Los seleccionados ya están baneados o no tienen datos para este baneo.');
    return;
  }
  const permanente=$('#visitorBulkPermanent')?.checked!==false||accion==='cuenta';
  const valorExpira=permanente?'':($('#visitorBulkExpires')?.value||'');
  let expiraEn=null;
  if(!permanente){
    const fecha=new Date(valorExpira);
    if(!Number.isFinite(fecha.getTime())||fecha.getTime()<=Date.now()){
      estadoBaneoMasivo('Indica una fecha futura de expiración o marca el baneo como permanente.');
      return;
    }
    expiraEn=fecha.toISOString();
  }
  const duracion=permanente?'de forma permanente':`hasta ${fechaVisitante(expiraEn)}`;
  const nombreDestinos=destinos.length===1?etiquetaSingular:etiqueta;
  const aviso=accion==='cuenta'
    ?`¿Bloquear ${destinos.length} ${nombreDestinos} y revocar sus sesiones activas?`
    :`¿Banear ${destinos.length} ${nombreDestinos} ${duracion}?`;
  if(!window.confirm(aviso))return;
  let correctos=0;const fallos=[];
  for(let indice=0;indice<destinos.length;indice++){
    const destino=destinos[indice];
    estadoBaneoMasivo(`Procesando ${indice+1} de ${destinos.length}…`);
    let error=null;
    if(tipo==='cuenta'){
      const respuesta=await supabaseClient.rpc('cambiar_estado_cliente_jefe',{
        p_id:destino,p_estado:'inactivo',p_motivo:motivo
      });
      error=respuesta.error;
    }else{
      const respuesta=await supabaseClient.rpc('bb_admin_baneo_guardar',{
        p_tipo:tipo,p_valor:String(destino),p_motivo:motivo,p_activo:true,p_expira_en:expiraEn
      });
      error=respuesta.error;
    }
    if(error){fallos.push(`${destino}: ${error.message}`);continue;}
    correctos++;
  }
  visitantesSeleccionados.clear();
  actualizarConteoSeleccion();
  if($('#visitorBulkReason'))$('#visitorBulkReason').value='';
  if($('#visitorBulkPermanent'))$('#visitorBulkPermanent').checked=true;
  actualizarExpiracionBulk();
  const duracionTexto=duracion.replace(/\.$/,'');
  const resultado=accion==='cuenta'
    ?`${correctos} ${correctos===1?'cuenta bloqueada':'cuentas bloqueadas'}`
    :`${correctos} ${correctos===1?etiquetaSingular:etiqueta} ${correctos===1?'bloqueado':'bloqueados'}`;
  estadoBaneoMasivo(fallos.length
    ?`${correctos} de ${destinos.length} procesados. Fallos: ${fallos.slice(0,3).join(' | ')}`
    :`${resultado} ${duracionTexto}.`);
  cargarVisitantes();
}

$('#adminRefreshVisitors')?.addEventListener('click',cargarVisitantes);
$('#visitorSelectAll')?.addEventListener('change',evento=>{
  visitantesSeleccionados=evento.target.checked?new Set(visitantesRegistrados.map(item=>String(item.visitor_id))):new Set();
  renderizarVisitantes();
});
$('#visitorBulkApply')?.addEventListener('click',aplicarBaneoMasivo);

function actualizarExpiracionForm(){
  const tipo=$('#banType')?.value;
  const permanente=$('#banPermanent')?.checked||tipo==='cuenta';
  if($('#banPermanent')){
    $('#banPermanent').checked=permanente;
    $('#banPermanent').disabled=tipo==='cuenta';
  }
  const expira=$('#banExpires');
  if(expira){expira.disabled=permanente;if(permanente)expira.value='';}
  if($('#banExpiresLabel'))$('#banExpiresLabel').classList.toggle('hidden',permanente);
}
function actualizarExpiracionBulk(){
  const permanente=$('#visitorBulkPermanent')?.checked!==false;
  const expira=$('#visitorBulkExpires');
  if(expira){expira.disabled=permanente;if(permanente)expira.value='';}
}
['#banSearch','#banStateFilter','#banTypeFilter','#banSoonWindow'].forEach(selector=>{
  $(selector)?.addEventListener('input',renderizarBaneos);
  $(selector)?.addEventListener('change',renderizarBaneos);
});
$('#banPermanent')?.addEventListener('change',actualizarExpiracionForm);
$('#banType')?.addEventListener('change',actualizarExpiracionForm);
$('#visitorBulkPermanent')?.addEventListener('change',actualizarExpiracionBulk);
actualizarExpiracionForm();
actualizarExpiracionBulk();

$('#visitorSearch')?.addEventListener('keydown',evento=>{
  if(evento.key==='Enter'){evento.preventDefault();cargarVisitantes();}
});
$('#banVisitorCurrent')?.addEventListener('click',()=>{
  if(!visitanteSeleccionado){estadoBaneo('Selecciona un visitante primero.');return;}
  $('#banType').value='visitante';
  $('#banValue').value=visitanteSeleccionado;
  actualizarExpiracionForm();
  estadoBaneo('Visitante cargado en el formulario.');
  $('#banReason').focus();
});
$('#banIpCurrent')?.addEventListener('click',()=>{
  const visitante=visitantesRegistrados.find(item=>item.visitor_id===visitanteSeleccionado);
  if(!visitante?.ip_hash){estadoBaneo('Este visitante no tiene IP registrada.');return;}
  $('#banType').value='ip_hash';
  $('#banValue').value=visitante.ip_hash;
  actualizarExpiracionForm();
  estadoBaneo('Hash de IP cargado en el formulario.');
  $('#banReason').focus();
});
$('#banAccountCurrent')?.addEventListener('click',async()=>{
  const visitante=visitantesRegistrados.find(item=>item.visitor_id===visitanteSeleccionado);
  if(!visitante?.customer_id){estadoBaneo('Este visitante no tiene una cuenta de cliente asociada.');return;}
  const motivo=window.prompt('Motivo del bloqueo de la cuenta:');
  if(!motivo||!motivo.trim())return;
  if(!window.confirm('¿Bloquear la cuenta y revocar sus sesiones activas?'))return;
  const {error}=await supabaseClient.rpc('cambiar_estado_cliente_jefe',{
    p_id:Number(visitante.customer_id),p_estado:'inactivo',p_motivo:motivo.trim()
  });
  if(error)return estadoBaneo(error.message);
  estadoBaneo('Cuenta bloqueada y sesiones revocadas.');
  cargarVisitantes();
});
$('#banSave')?.addEventListener('click',async()=>{
  const valor=$('#banValue').value.trim();
  if(!valor){estadoBaneo('Indica el valor del baneo.');return;}
  const tipo=$('#banType').value;
  const permanente=$('#banPermanent')?.checked!==false||tipo==='cuenta';
  const expira=permanente?'':($('#banExpires')?.value||'');
  if(tipo==='cuenta'){
    if(!window.confirm('¿Bloquear la cuenta y revocar sus sesiones activas?'))return;
    estadoBaneo('Guardando baneo…');
    const {error}=await supabaseClient.rpc('cambiar_estado_cliente_jefe',{
      p_id:Number(valor),p_estado:'inactivo',p_motivo:$('#banReason').value.trim()||'Bloqueo desde el panel'
    });
    if(error)return estadoBaneo(error.message);
    $('#banValue').value='';
    $('#banReason').value='';
    estadoBaneo('Cuenta bloqueada y sesiones revocadas.');
    cargarVisitantes();
    return;
  }
  if(!permanente&&!expira){estadoBaneo('Indica la fecha de expiración o marca el baneo como permanente.');return;}
  estadoBaneo('Guardando baneo…');
  const {error}=await supabaseClient.rpc('bb_admin_baneo_guardar',{
    p_tipo:tipo,
    p_valor:valor,
    p_motivo:$('#banReason').value.trim()||null,
    p_activo:$('#banActive').checked,
    p_expira_en:expira?new Date(expira).toISOString():null
  });
  if(error)return estadoBaneo(error.message);
  $('#banValue').value='';
  $('#banReason').value='';
  if($('#banPermanent'))$('#banPermanent').checked=true;
  actualizarExpiracionForm();
  estadoBaneo(permanente?'Baneo permanente guardado.':'Baneo temporal guardado.');
  cargarVisitantes();
});

// Estado de productos seleccionados para el pack
let packSelected = [];

function renderPackSelected(){
  const cont=document.querySelector('#packSelectedProducts');
  const summary=document.querySelector('#packSummary');
  if(!cont) return;
  cont.innerHTML = packSelected.length ? packSelected.map((p,i)=>`
    <div class="admin-list-item">
      <div><strong>${escapar(p.nombre)}</strong><span>S/ ${Number(p.precio).toFixed(2)} x ${p.qty}</span></div>
      <div style="display:flex;gap:6px;align-items:center;">
        <input type="number" min="1" value="${p.qty}" data-idx="${i}" class="pack-qty" style="width:60px;">
        <button type="button" data-remove="${i}" class="icon-btn">×</button>
      </div>
    </div>`).join('') : '<p style="color:#94a3b8;font-size:12px;">No hay productos seleccionados.</p>';
  cont.querySelectorAll('.pack-qty').forEach(inp=>inp.addEventListener('change',e=>{
    const i=Number(e.target.dataset.idx);
    packSelected[i].qty=Math.max(1,Number(e.target.value)||1);
    renderPackSelected();
  }));
  cont.querySelectorAll('[data-remove]').forEach(btn=>btn.addEventListener('click',e=>{
    const i=Number(e.target.dataset.remove);
    packSelected.splice(i,1);
    renderPackSelected();
  }));
  // summary
  if(summary){
    const suma=packSelected.reduce((a,p)=>a+Number(p.precio)*p.qty,0);
    const sugerido=(suma*0.9).toFixed(2);
    summary.innerHTML = packSelected.length ? `<div class="admin-list-item"><div><strong>Resumen</strong><span>Suma individual: S/ ${suma.toFixed(2)} • Precio sugerido (10% desc.): S/ ${sugerido}</span></div><button type="button" id="applySuggestedPrice" class="btn secondary">Usar precio sugerido</button></div>` : '';
    const btn=document.querySelector('#applySuggestedPrice');
    if(btn) btn.onclick=()=>{ document.querySelector('#packPrice').value=sugerido; };
  }
}

async function buscarProductosPack(q){
  const res=document.querySelector('#packProductResults');
  if(!res) return;
  if(!q){res.innerHTML='';return;}
  const {data}=await supabaseClient.from('catalogo_productos').select('id,nombre,precio_venta').ilike('nombre','%'+q+'%').limit(8);
  res.innerHTML=(data||[]).map(p=>`<div class="admin-list-item" style="cursor:pointer;" data-add="${p.id}" data-nombre="${escapar(p.nombre)}" data-precio="${p.precio_venta}"><div><strong>${escapar(p.nombre)}</strong><span>S/ ${Number(p.precio_venta).toFixed(2)}</span></div><button type="button" class="icon-btn">+</button></div>`).join('');
  res.querySelectorAll('[data-add]').forEach(el=>el.addEventListener('click',()=>{
    const id=Number(el.dataset.add);
    if(packSelected.find(p=>p.id===id)){ informar('Ya agregado.'); return; }
    packSelected.push({id, nombre:el.dataset.nombre, precio:Number(el.dataset.precio), qty:1});
    renderPackSelected();
  }));
}

document.querySelector('#packProductSearch')?.addEventListener('input', e=>buscarProductosPack(e.target.value.trim()));

document.querySelector('#adminPackForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const nombre=document.querySelector('#packName').value.trim();
  const desc=document.querySelector('#packDesc').value.trim();
  const precio=Number(document.querySelector('#packPrice').value);
  const stock=Number(document.querySelector('#packStock').value);
  const start=document.querySelector('#packStart').value;
  const end=document.querySelector('#packEnd').value;
  if(!packSelected.length){informar('Agrega al menos un producto.');return;}
  const editingId=document.querySelector('#adminPackForm').dataset.editingId;
  let packId;
  if(editingId){
    const {error}=await supabaseClient.from('packs').update({nombre,descripcion:desc,precio_especial:precio,stock,inicia_en:start?new Date(start).toISOString():new Date().toISOString(),termina_en:end?new Date(end).toISOString():null}).eq('id',editingId);
    if(error){informar(error.message);return;}
    packId=Number(editingId);
    await supabaseClient.from('pack_items').delete().eq('id_pack',packId);
  } else {
    const {data:pack,error}=await supabaseClient.from('packs').insert({nombre,descripcion:desc,precio_especial:precio,stock,inicia_en:start?new Date(start).toISOString():new Date().toISOString(),termina_en:end?new Date(end).toISOString():null,activo:true}).select('id').single();
    if(error){informar(error.message);return;}
    packId=pack.id;
  }
  if(error){informar(error.message);return;}
  const items=packSelected.map(p=>({id_pack:packId,id_producto:p.id,cantidad:p.qty}));
  const {error:e2}=await supabaseClient.from('pack_items').insert(items);
  if(e2){informar(e2.message);return;}
  informar('Pack guardado.');
  e.target.reset();
  delete document.querySelector('#adminPackForm').dataset.editingId;
  packSelected=[];
  renderPackSelected();
  cargarPacks();
});
async function cargarAnalisis(){
  const d=document.querySelector('#analisisDescuentos');
  const pk=document.querySelector('#analisisPacks');
  const mg=document.querySelector('#analisisMargen');
  if(!d||!pk||!mg) return;
  d.textContent='Cargando...';
  const {data:prods,error}=await supabaseClient.from('catalogo_productos').select('id,nombre,precio_venta,porcentaje_descuento,es_pack,existencias').order('porcentaje_descuento',{ascending:false}).limit(20);
  if(error){d.textContent=error.message;return;}
  const all=prods||[];
  const desc=all.filter(p=>Number(p.porcentaje_descuento)>0).slice(0,20);
  d.innerHTML=desc.length?desc.map(p=>`<div class="admin-list-item"><div><strong>${escapar(p.nombre)}</strong><span>-${p.porcentaje_descuento}% • S/ ${Number(p.precio_venta).toFixed(2)}</span></div></div>`).join(''):'Sin descuentos activos.';
  const packs=all.filter(p=>p.es_pack).slice(0,10);
  pk.innerHTML=packs.length?packs.map(p=>`<div class="admin-list-item"><div><strong>${escapar(p.nombre)}</strong><span>S/ ${Number(p.precio_venta).toFixed(2)} • ${p.existencias} und.</span></div></div>`).join(''):'Sin productos marcados como pack.';
  const margen=[...all].sort((a,b)=>Number(b.precio_venta)-Number(a.precio_venta)).slice(0,10);
  mg.innerHTML=margen.map(p=>`<div class="admin-list-item"><div><strong>${escapar(p.nombre)}</strong><span>Precio: S/ ${Number(p.precio_venta).toFixed(2)} • Margen estimado: S/ ${(Number(p.precio_venta)*0.3).toFixed(2)}</span></div></div>`).join('');
}
document.querySelector('#adminRefreshAnalisis')?.addEventListener('click',cargarAnalisis);

async function cargarPacks(){
  const list=document.querySelector('#adminPacksList');
  const sel=document.querySelector('#packProducts');
  if(!list||!sel) return;
  // populate products
  const {data:prods}=await supabaseClient.from('catalogo_productos').select('id,nombre').order('nombre');
  sel.innerHTML=(prods||[]).map(p=>`<option value="${p.id}">${escapar(p.codigo||'')} - ${escapar(p.nombre)}</option>`).join('');
  // list packs
  list.textContent='Cargando...';
  const {data:packs,error}=await supabaseClient.from('catalogo_packs').select('*');
  if(error){list.textContent=error.message;return;}
  const ids=(packs||[]).map(p=>p.id);
  // fetch items
  let itemsByPack=new Map();
  if(ids.length){
    const {data:items}=await supabaseClient.from('pack_items').select('id_pack,id_producto,cantidad').in('id_pack',ids);
    (items||[]).forEach(it=>{if(!itemsByPack.has(it.id_pack)) itemsByPack.set(it.id_pack,[]); itemsByPack.get(it.id_pack).push(it);});
  }
  list.innerHTML=(packs||[]).length?(packs||[]).map(p=>`<article class="admin-list-item"><div><strong>${escapar(p.nombre)}</strong><span>S/ ${Number(p.precio_especial).toFixed(2)} • Stock: ${p.stock} • Items: ${(itemsByPack.get(p.id)||[]).length} • ${p.activo?'Activo':'Inactivo'}</span></div><div class="admin-actions"><button class="icon-btn" data-edit-pack="${p.id}" title="Editar">Editar</button><button class="icon-btn" data-toggle-pack="${p.id}" data-active="${p.activo}" title="${p.activo?'Desactivar':'Activar'}">${p.activo?'Desactivar':'Activar'}</button><button class="icon-btn" data-delete-pack="${p.id}" title="Eliminar">Eliminar</button></div></article>`).join(''):'Sin packs registrados.';
  // bind edit
  list.querySelectorAll('[data-edit-pack]').forEach(b=>b.addEventListener('click',async()=>{
    const id=Number(b.dataset.editPack);
    const pack=(packs||[]).find(x=>x.id===id);
    if(!pack) return;
    document.querySelector('#packName').value=pack.nombre||'';
    document.querySelector('#packDesc').value=pack.descripcion||'';
    document.querySelector('#packPrice').value=pack.precio_especial;
    document.querySelector('#packStock').value=pack.stock;
    document.querySelector('#packStart').value=pack.inicia_en?new Date(pack.inicia_en).toISOString().slice(0,16):'';
    document.querySelector('#packEnd').value=pack.termina_en?new Date(pack.termina_en).toISOString().slice(0,16):'';
    // load items
    const {data:items}=await supabaseClient.from('pack_items').select('id_producto,cantidad').eq('id_pack',id);
    packSelected=[];
    for(const it of (items||[])){
      const {data:prod}=await supabaseClient.from('productos').select('id,nombre,precio').eq('id',it.id_producto).maybeSingle();
      if(prod) packSelected.push({id:prod.id,nombre:prod.nombre,precio:Number(prod.precio),qty:it.cantidad});
    }
    renderPackSelected();
    // store editing id
    document.querySelector('#adminPackForm').dataset.editingId=id;
  }));
  // toggle
  list.querySelectorAll('[data-toggle-pack]').forEach(b=>b.addEventListener('click',async()=>{
    const id=Number(b.dataset.togglePack);
    const activo=b.dataset.active!=='true';
    const {error}=await supabaseClient.from('packs').update({activo}).eq('id',id);
    if(error){informar(error.message);return;}
    informar(activo?'Pack activado.':'Pack desactivado.');
    cargarPacks();
  }));
  // delete
  list.querySelectorAll('[data-delete-pack]').forEach(b=>b.addEventListener('click',async()=>{
    const id=Number(b.dataset.deletePack);
    if(!confirm('¿Eliminar este pack?')) return;
    await supabaseClient.from('pack_items').delete().eq('id_pack',id);
    const {error}=await supabaseClient.from('packs').delete().eq('id',id);
    if(error){informar(error.message);return;}
    informar('Pack eliminado.');
    cargarPacks();
  }));
}
document.querySelector('#adminPackForm')?.addEventListener('submit',async e=>{
  e.preventDefault();
  const nombre=document.querySelector('#packName').value.trim();
  const desc=document.querySelector('#packDesc').value.trim();
  const precio=Number(document.querySelector('#packPrice').value);
  const stock=Number(document.querySelector('#packStock').value);
  const start=document.querySelector('#packStart').value;
  const end=document.querySelector('#packEnd').value;
  const selected=[...document.querySelector('#packProducts').selectedOptions].map(o=>Number(o.value));
  if(!selected.length){informar('Selecciona al menos un producto.');return;}
  const editingId=document.querySelector('#adminPackForm').dataset.editingId;
  let packId;
  if(editingId){
    const {error}=await supabaseClient.from('packs').update({nombre,descripcion:desc,precio_especial:precio,stock,inicia_en:start?new Date(start).toISOString():new Date().toISOString(),termina_en:end?new Date(end).toISOString():null}).eq('id',editingId);
    if(error){informar(error.message);return;}
    packId=Number(editingId);
    await supabaseClient.from('pack_items').delete().eq('id_pack',packId);
  } else {
    const {data:pack,error}=await supabaseClient.from('packs').insert({nombre,descripcion:desc,precio_especial:precio,stock,inicia_en:start?new Date(start).toISOString():new Date().toISOString(),termina_en:end?new Date(end).toISOString():null,activo:true}).select('id').single();
    if(error){informar(error.message);return;}
    packId=pack.id;
  }
  const items=selected.map(id=>({id_pack:packId,id_producto:id,cantidad:1}));
  const {error:e2}=await supabaseClient.from('pack_items').insert(items);
  if(e2){informar(e2.message);return;}
  informar('Pack guardado.');
  e.target.reset();
  cargarPacks();
});
async function cargarTemas(){
  const list=document.querySelector('#adminThemesList');
  if(!list) return;
  list.textContent='Cargando...';
  const {data,error}=await supabaseClient.from('site_themes').select('*').order('nombre');
  if(error){list.textContent=error.message;return;}
  list.innerHTML=(data||[]).map(t=>`<article class="admin-list-item"><div style="display:flex;align-items:center;gap:10px;"><span style="width:24px;height:24px;border-radius:50%;background:${t.preview_color||'#2563eb'};display:inline-block;"></span><div><strong>${escapar(t.nombre)}</strong><span>${escapar(t.descripcion||'')}</span></div></div><div class="admin-actions"><button class="icon-btn" data-activate-theme="${t.id}" title="Activar">${t.activo?'Activo':'Activar'}</button></div></article>`).join('')||'Sin temas.';
  list.querySelectorAll('[data-activate-theme]').forEach(b=>b.addEventListener('click',async()=>{
    const id=Number(b.dataset.activateTheme);
    const {error}=await supabaseClient.from('site_themes').update({activo:true}).eq('id',id);
    if(error){informar(error.message);return;}
    informar('Tema activado. Se aplicará a todos los usuarios.');
    cargarTemas();
  }));
}
document.querySelector('#adminRefreshThemes')?.addEventListener('click',cargarTemas);
