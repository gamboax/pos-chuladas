import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";

const CATEGORIES = [
  "Anillo",
  "Pulsera",
  "Tobillera",
  "Collar",
  "Cadena",
  "Dije",
  "Rosario",
  "Brazalete",
  "Arete",
];

const PAYMENT_METHODS = ["Efectivo", "Transferencia", "Tarjeta", "Mixto"];

function money(value) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

function prefixFromCity(city) {
  return (
    String(city || "GEN")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .slice(0, 3) || "GEN"
  );
}

function onlyNumbers(value) {
  return String(value || "").replace(/\D/g, "");
}

function plural(category, quantity) {
  if (quantity === 1) return category;
  if (category === "Collar") return "Collares";
  if (category === "Pulsera") return "Pulseras";
  if (category === "Tobillera") return "Tobilleras";
  if (category === "Cadena") return "Cadenas";
  if (category === "Dije") return "Dijes";
  if (category === "Rosario") return "Rosarios";
  if (category === "Brazalete") return "Brazaletes";
  if (category === "Arete") return "Aretes";
  return `${category}s`;
}

function groupItems(items) {
  const grouped = [];

  items.forEach((item) => {
    const existing = grouped.find(
      (row) => row.category === item.category && row.price === item.price
    );

    if (existing) {
      existing.quantity += item.quantity;
      existing.subtotal += item.quantity * item.price;
    } else {
      grouped.push({
        category: item.category,
        quantity: item.quantity,
        price: item.price,
        subtotal: item.quantity * item.price,
      });
    }
  });

  return grouped;
}

function normalizeSale(row) {
  return {
    id: row.id,
    folio: row.folio,
    city: row.city,
    cashierName: row.cashier_name,
    date: row.sale_date,
    time: row.sale_time?.slice(0, 5),
    total: Number(row.total),
    paymentMethod: row.payment_method,
    customerName: row.customer_name || "",
    customerPhone: row.customer_phone || "",
    customerType: row.customer_type || "",
    items: (row.sale_items || []).map((item) => ({
      category: item.category,
      quantity: item.quantity,
      price: Number(item.unit_price),
      subtotal: Number(item.subtotal),
    })),
  };
}

export default function App() {
  const [cashier, setCashier] = useState(null);
  const [loginName, setLoginName] = useState("");
  const [pin, setPin] = useState("");
  const [loginError, setLoginError] = useState("");

  const [city, setCity] = useState("");
  const [cityDraft, setCityDraft] = useState("");
  const [cityConfirmed, setCityConfirmed] = useState(false);

  const [screen, setScreen] = useState("cashier");
  const [menuOpen, setMenuOpen] = useState(false);

  const [items, setItems] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [captureStep, setCaptureStep] = useState("quantity");
  const [quantityInput, setQuantityInput] = useState("");
  const [priceInput, setPriceInput] = useState("");

  const [paymentMethod, setPaymentMethod] = useState("Efectivo");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerType, setCustomerType] = useState("");

  const [sales, setSales] = useState([]);
  const [lastSale, setLastSale] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const [adminSearch, setAdminSearch] = useState("");
  const [selectedSale, setSelectedSale] = useState(null);

  const groupedItems = useMemo(() => groupItems(items), [items]);
  const total = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity * item.price, 0),
    [items]
  );

  const folio = `${prefixFromCity(city)}-${String(Date.now()).slice(-5)}`;

  const filteredSales = useMemo(() => {
    const search = adminSearch.trim().toLowerCase();

    if (!search) return sales;

    return sales.filter((sale) =>
      [
        sale.folio,
        sale.city,
        sale.cashierName,
        sale.paymentMethod,
        sale.customerName,
        sale.customerPhone,
        sale.customerType,
        ...sale.items.map((item) => item.category),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search)
    );
  }, [sales, adminSearch]);

  const dashboardTotal = filteredSales.reduce((sum, sale) => sum + sale.total, 0);
  const averageTicket = filteredSales.length
    ? Math.round(dashboardTotal / filteredSales.length)
    : 0;

  useEffect(() => {
    loadSales();
  }, []);

  async function login() {
    setLoginError("");

    const { data, error } = await supabase.rpc("verify_cashier_pin", {
      p_name: loginName,
      p_pin: pin,
    });

    if (error) {
      setLoginError(error.message);
      return;
    }

    if (!data || data.length === 0) {
      setLoginError("Nombre o PIN incorrecto");
      return;
    }

    setCashier(data[0]);
  }

  async function loadSales() {
    const { data, error } = await supabase
      .from("sales")
      .select("*, sale_items(*)")
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      return;
    }

    setSales((data || []).map(normalizeSale));
  }

  function confirmCity() {
    if (!cityDraft.trim()) return;
    setCity(cityDraft.trim());
    setCityConfirmed(true);
    setScreen("cashier");
  }

  function changeCity() {
    setCityDraft(city);
    setCityConfirmed(false);
    setMenuOpen(false);
    setScreen("cashier");
  }

  function logout() {
    setCashier(null);
    setCity("");
    setCityDraft("");
    setCityConfirmed(false);
    setMenuOpen(false);
    setItems([]);
    setScreen("cashier");
  }

  function openCapture(category) {
    setSelectedCategory(category);
    setQuantityInput("");
    setPriceInput("");
    setCaptureStep("quantity");
    setScreen("capture");
  }

  function pressKey(key) {
    if (captureStep === "quantity") {
      if (key === ".") return;
      setQuantityInput((prev) => `${prev}${key}`.replace(/^0+(?=[0-9])/, ""));
      return;
    }

    if (key === "." && priceInput.includes(".")) return;
    setPriceInput((prev) => `${prev}${key}`.replace(/^0+(?=[0-9])/, ""));
  }

  function deleteKey() {
    if (captureStep === "quantity") {
      setQuantityInput((prev) => prev.slice(0, -1));
      return;
    }

    setPriceInput((prev) => prev.slice(0, -1));
  }

  function nextCaptureStep() {
    if (captureStep === "quantity") {
      if (Number(quantityInput) <= 0) return;
      setCaptureStep("price");
      return;
    }

    addItem();
  }

  function addItem() {
    const quantity = Number(quantityInput);
    const price = Number(priceInput);

    if (!selectedCategory || quantity <= 0 || price <= 0) return;

    setItems((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        category: selectedCategory,
        quantity,
        price,
      },
    ]);

    setSelectedCategory("");
    setQuantityInput("");
    setPriceInput("");
    setCaptureStep("quantity");
    setScreen("cashier");
  }

  function removeLastItem() {
    setItems((prev) => prev.slice(0, -1));
  }

  function clearSale() {
    setItems([]);
    setPaymentMethod("Efectivo");
    setCustomerName("");
    setCustomerPhone("");
    setCustomerType("");
    setSaveError("");
  }

  async function saveSale() {
    if (!cashier || !city.trim() || groupedItems.length === 0) {
      setSaveError("Falta ciudad o productos.");
      return;
    }

    setSaving(true);
    setSaveError("");

    const now = new Date();

    const { data: sale, error: saleError } = await supabase
      .from("sales")
      .insert({
        local_id: crypto.randomUUID(),
        folio,
        city: city.trim(),
        cashier_id: cashier.id,
        cashier_name: cashier.name,
        sale_date: now.toISOString().slice(0, 10),
        sale_time: now.toTimeString().slice(0, 8),
        total,
        payment_method: paymentMethod,
        customer_name: customerName.trim() || null,
        customer_phone: customerPhone.trim() || null,
        customer_type: customerType || null,
      })
      .select()
      .single();

    if (saleError) {
      setSaving(false);
      setSaveError(saleError.message);
      return;
    }

    const saleItems = groupedItems.map((item) => ({
      sale_id: sale.id,
      category: item.category,
      quantity: item.quantity,
      unit_price: item.price,
      subtotal: item.subtotal,
    }));

    const { error: itemsError } = await supabase
      .from("sale_items")
      .insert(saleItems);

    setSaving(false);

    if (itemsError) {
      setSaveError(itemsError.message);
      return;
    }

    const savedSale = {
      id: sale.id,
      folio: sale.folio,
      city: sale.city,
      cashierName: sale.cashier_name,
      date: sale.sale_date,
      time: sale.sale_time.slice(0, 5),
      total: Number(sale.total),
      paymentMethod: sale.payment_method,
      customerName: sale.customer_name || "",
      customerPhone: sale.customer_phone || "",
      customerType: sale.customer_type || "",
      items: groupedItems,
    };

    setLastSale(savedSale);
    clearSale();
    setScreen("saved");
    await loadSales();
  }

  function buildTicket(sale) {
    const lines = sale.items
      .map(
        (item) =>
          `${item.quantity} ${plural(item.category, item.quantity)} x $${item.price} = $${item.subtotal}`
      )
      .join("\n");

    return `JOYERÍA CHULADAS MAYOREO

Folio: ${sale.folio}
Fecha: ${sale.date}
Hora: ${sale.time}
Ciudad: ${sale.city}
Cobró: ${sale.cashierName}

${lines}

TOTAL: ${money(sale.total)}
Pago: ${sale.paymentMethod}
${sale.customerName ? `Cliente: ${sale.customerName}` : ""}
${sale.customerPhone ? `Cel: ${sale.customerPhone}` : ""}
${sale.customerType ? `Tipo: ${sale.customerType}` : ""}

Gracias por tu compra.`;
  }

  function sendWhatsApp(sale) {
    const phone = onlyNumbers(sale.customerPhone);
    const text = encodeURIComponent(buildTicket(sale));

    if (!phone) {
      window.open(`https://wa.me/?text=${text}`, "_blank");
      return;
    }

    const finalPhone = phone.length === 10 ? `52${phone}` : phone;
    window.open(`https://wa.me/${finalPhone}?text=${text}`, "_blank");
  }

  if (!cashier) {
    return (
      <div className="min-h-screen bg-zinc-100 p-4 font-sans flex items-center">
        <section className="max-w-sm mx-auto w-full bg-white rounded-3xl shadow-xl p-5 border space-y-5">
          <div>
            <div className="text-sm text-zinc-500">POS Chuladas</div>
            <h1 className="text-3xl font-bold">Inicio de caja</h1>
            <p className="text-sm text-zinc-500">Ingresa nombre y PIN.</p>
          </div>

          <input
            value={loginName}
            onChange={(event) => setLoginName(event.target.value)}
            placeholder="Nombre"
            className="w-full h-14 rounded-2xl border px-4 text-lg"
          />

          <input
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            placeholder="PIN"
            type="password"
            className="w-full h-14 rounded-2xl border px-4 text-lg"
          />

          <button
            onClick={login}
            className="w-full h-16 rounded-2xl bg-black text-white text-lg font-bold"
          >
            Entrar
          </button>

          {loginError && <p className="text-red-600 text-sm">{loginError}</p>}
        </section>
      </div>
    );
  }

  if (!cityConfirmed) {
    return (
      <div className="min-h-screen bg-zinc-100 p-4 font-sans flex items-center">
        <section className="max-w-sm mx-auto w-full bg-white rounded-3xl shadow-xl p-5 border space-y-5">
          <div>
            <div className="text-sm text-zinc-500">Cobrando: {cashier.name}</div>
            <h1 className="text-3xl font-bold">Ciudad del evento</h1>
            <p className="text-sm text-zinc-500">
              Define la ciudad antes de empezar a cobrar.
            </p>
          </div>

          <input
            value={cityDraft}
            onChange={(event) => setCityDraft(event.target.value)}
            placeholder="Ej. Matehuala"
            className="w-full h-14 rounded-2xl border px-4 text-lg"
          />

          <button
            onClick={confirmCity}
            disabled={!cityDraft.trim()}
            className="w-full h-16 rounded-2xl bg-black text-white text-lg font-bold disabled:opacity-40"
          >
            Empezar venta
          </button>

          <button
            onClick={logout}
            className="w-full h-12 rounded-2xl border text-red-600 font-semibold"
          >
            Salir
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-100 p-4 font-sans text-zinc-950">
      <div className="max-w-sm mx-auto space-y-4">
        <header className="bg-white rounded-3xl shadow p-3 border sticky top-2 z-20 flex justify-between items-center">
          <div>
            <div className="text-sm text-zinc-500">Cobrando: {cashier.name}</div>
            <div className="font-bold">{city}</div>
          </div>

          <button
            onClick={() => setMenuOpen((value) => !value)}
            className="w-12 h-12 rounded-2xl bg-black text-white text-2xl font-bold"
          >
            ☰
          </button>
        </header>

        {menuOpen && (
          <section className="bg-white rounded-3xl shadow-xl p-3 border space-y-2">
            {[
              ["cashier", "Caja"],
              ["summary", "Venta"],
              ["admin", "Admin"],
            ].map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  setScreen(key);
                  setMenuOpen(false);
                }}
                className={`w-full h-12 rounded-2xl font-semibold ${
                  screen === key ? "bg-black text-white" : "bg-zinc-100"
                }`}
              >
                {label}
              </button>
            ))}

            <button
              onClick={changeCity}
              className="w-full h-12 rounded-2xl border font-semibold"
            >
              Cambiar ciudad
            </button>

            <button
              onClick={logout}
              className="w-full h-12 rounded-2xl border text-red-600 font-semibold"
            >
              Salir
            </button>
          </section>
        )}

        {screen === "cashier" && (
          <section className="bg-white rounded-3xl shadow-xl p-4 space-y-4 border">
            <div>
              <div className="flex justify-between items-center text-sm text-zinc-500">
                <span>{city}</span>
                <span>{folio}</span>
              </div>

              <div className="text-5xl font-bold tracking-tight">{money(total)}</div>

              <div className="text-sm text-zinc-500">{items.length} captura(s)</div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {CATEGORIES.map((category) => (
                <button
                  key={category}
                  onClick={() => openCapture(category)}
                  className="h-16 rounded-2xl bg-black text-white text-lg font-medium active:scale-95 transition"
                >
                  {category}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2">
              <button
                onClick={removeLastItem}
                disabled={items.length === 0}
                className="rounded-2xl border h-14 font-medium disabled:opacity-40"
              >
                Borrar
              </button>

              <button
                onClick={() => setScreen("summary")}
                className="rounded-2xl border h-14 font-medium"
              >
                Ver venta
              </button>

              <button
                onClick={() => items.length > 0 && setScreen("checkout")}
                disabled={items.length === 0}
                className="rounded-2xl bg-emerald-500 text-white h-14 font-bold disabled:opacity-40"
              >
                Totalizar
              </button>
            </div>
          </section>
        )}

        {screen === "capture" && (
          <section className="bg-white rounded-3xl shadow-xl p-4 border space-y-4">
            <div>
              <div className="text-sm text-zinc-500">Captura de producto</div>
              <div className="text-3xl font-bold">{selectedCategory}</div>
            </div>

            <button
              onClick={() => setCaptureStep("quantity")}
              className={`w-full rounded-2xl p-4 flex justify-between ${
                captureStep === "quantity" ? "bg-black text-white" : "bg-zinc-100"
              }`}
            >
              <span>Cantidad</span>
              <strong>{quantityInput || "0"}</strong>
            </button>

            <button
              onClick={() => quantityInput && setCaptureStep("price")}
              className={`w-full rounded-2xl p-4 flex justify-between ${
                captureStep === "price" ? "bg-black text-white" : "bg-zinc-100"
              }`}
            >
              <span>Precio</span>
              <strong>{priceInput || "0"}</strong>
            </button>

            <div className="bg-emerald-500 text-white rounded-2xl p-4 flex justify-between">
              <span>Subtotal</span>
              <strong>{money(Number(quantityInput || 0) * Number(priceInput || 0))}</strong>
            </div>

            <div className="rounded-2xl bg-zinc-100 px-4 py-3 text-right text-3xl font-bold">
              {captureStep === "quantity" ? quantityInput || "0" : priceInput || "0"}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => (
                <button
                  key={number}
                  onClick={() => pressKey(String(number))}
                  className="h-16 rounded-2xl border bg-white text-2xl font-semibold"
                >
                  {number}
                </button>
              ))}

              <button onClick={deleteKey} className="h-16 rounded-2xl border text-xl">
                ←
              </button>

              <button onClick={() => pressKey("0")} className="h-16 rounded-2xl border text-2xl">
                0
              </button>

              <button onClick={() => pressKey(".")} className="h-16 rounded-2xl border text-xl">
                .
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setScreen("cashier")}
                className="h-14 rounded-2xl border font-medium"
              >
                Cancelar
              </button>

              <button
                onClick={nextCaptureStep}
                className="h-14 rounded-2xl bg-emerald-500 text-white font-bold"
              >
                {captureStep === "quantity" ? "Siguiente" : "Agregar"}
              </button>
            </div>
          </section>
        )}

        {(screen === "summary" || screen === "checkout") && (
          <section className="bg-white rounded-3xl shadow-xl p-4 border space-y-4">
            <div>
              <div className="text-sm text-zinc-500">
                {screen === "checkout" ? "Venta final" : "Venta actual"}
              </div>
              <div className="text-3xl font-bold">{folio}</div>
            </div>

            {groupedItems.length > 0 ? (
              <div className="rounded-2xl bg-zinc-100 p-4 space-y-2 text-sm">
                {groupedItems.map((item) => (
                  <div
                    key={`${item.category}-${item.price}`}
                    className="flex justify-between gap-2"
                  >
                    <span>
                      {item.quantity} {plural(item.category, item.quantity)} x ${item.price}
                    </span>
                    <strong>${item.subtotal}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl bg-zinc-100 p-5 text-center text-zinc-500">
                No hay productos capturados.
              </div>
            )}

            <div className="bg-black text-white rounded-2xl p-5 flex justify-between items-center">
              <span>TOTAL</span>
              <span className="text-4xl font-bold">{money(total)}</span>
            </div>

            {screen === "checkout" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_METHODS.map((method) => (
                    <button
                      key={method}
                      onClick={() => setPaymentMethod(method)}
                      className={`h-14 rounded-2xl border font-medium ${
                        paymentMethod === method
                          ? "bg-emerald-500 text-white border-emerald-500"
                          : "bg-white"
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>

                <div className="space-y-3 bg-zinc-100 p-4 rounded-2xl">
                  <input
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                    placeholder="Nombre cliente opcional"
                    className="w-full h-12 rounded-xl px-3 border"
                  />

                  <input
                    value={customerPhone}
                    onChange={(event) => setCustomerPhone(event.target.value)}
                    placeholder="Celular para WhatsApp"
                    className="w-full h-12 rounded-xl px-3 border"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    {["Revender", "Uso propio"].map((type) => (
                      <button
                        key={type}
                        onClick={() => setCustomerType(type)}
                        className={`h-12 rounded-xl border font-medium ${
                          customerType === type ? "bg-black text-white" : "bg-white"
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                {saveError && <p className="text-sm text-red-600">{saveError}</p>}
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setScreen("cashier")}
                className="h-14 rounded-2xl border font-medium"
              >
                Regresar
              </button>

              {screen === "summary" ? (
                <button
                  onClick={() => groupedItems.length > 0 && setScreen("checkout")}
                  disabled={groupedItems.length === 0}
                  className="h-14 rounded-2xl bg-emerald-500 text-white font-bold disabled:opacity-40"
                >
                  Totalizar
                </button>
              ) : (
                <button
                  onClick={saveSale}
                  disabled={saving}
                  className="h-14 rounded-2xl bg-emerald-500 text-white font-bold disabled:opacity-40"
                >
                  {saving ? "Guardando..." : "Guardar venta"}
                </button>
              )}
            </div>
          </section>
        )}

        {screen === "saved" && lastSale && (
          <section className="bg-white rounded-3xl shadow-xl p-4 border space-y-4">
            <div className="text-center">
              <div className="text-2xl font-bold">Venta guardada</div>
              <div className="text-zinc-500">
                Folio {lastSale.folio} · {money(lastSale.total)}
              </div>
            </div>

            <pre className="bg-zinc-100 rounded-2xl p-4 text-xs whitespace-pre-wrap overflow-auto max-h-72">
              {buildTicket(lastSale)}
            </pre>

            <button
              onClick={() => sendWhatsApp(lastSale)}
              className="w-full h-14 rounded-2xl border font-medium"
            >
              Enviar WhatsApp
            </button>

            <button
              onClick={() => setScreen("cashier")}
              className="w-full h-16 rounded-2xl bg-black text-white text-lg font-bold"
            >
              Nueva venta
            </button>
          </section>
        )}

        {screen === "admin" && (
          <section className="bg-white rounded-3xl shadow-xl p-4 border space-y-4">
            <div>
              <div className="text-sm text-zinc-500">Admin</div>
              <div className="text-3xl font-bold">Ventas</div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-zinc-100 rounded-2xl p-4">
                <div className="text-sm text-zinc-500">Total</div>
                <div className="text-2xl font-bold">{money(dashboardTotal)}</div>
              </div>

              <div className="bg-zinc-100 rounded-2xl p-4">
                <div className="text-sm text-zinc-500">Ventas</div>
                <div className="text-2xl font-bold">{filteredSales.length}</div>
              </div>

              <div className="bg-zinc-100 rounded-2xl p-4">
                <div className="text-sm text-zinc-500">Ticket prom.</div>
                <div className="text-2xl font-bold">{money(averageTicket)}</div>
              </div>

              <div className="bg-zinc-100 rounded-2xl p-4">
                <div className="text-sm text-zinc-500">Cajero</div>
                <div className="text-lg font-bold">{cashier.name}</div>
              </div>
            </div>

            <input
              value={adminSearch}
              onChange={(event) => setAdminSearch(event.target.value)}
              placeholder="Buscar venta..."
              className="w-full h-12 rounded-xl px-3 border bg-white"
            />

            <button
              onClick={loadSales}
              className="w-full h-12 rounded-2xl bg-black text-white font-bold"
            >
              Actualizar ventas
            </button>

            <div className="bg-zinc-100 rounded-2xl p-4 space-y-2">
              {filteredSales.map((sale) => (
                <button
                  key={sale.id}
                  onClick={() => setSelectedSale(sale)}
                  className="w-full bg-white border rounded-2xl p-3 text-left"
                >
                  <div className="flex justify-between">
                    <strong>{sale.folio}</strong>
                    <strong>{money(sale.total)}</strong>
                  </div>
                  <div className="text-xs text-zinc-500">
                    {sale.time} · {sale.city} · {sale.paymentMethod}
                  </div>
                </button>
              ))}
            </div>

            {selectedSale && (
              <div className="bg-black text-white rounded-3xl p-4 space-y-3">
                <div className="flex justify-between">
                  <div>
                    <div className="text-sm text-zinc-400">Detalle</div>
                    <div className="text-2xl font-bold">{selectedSale.folio}</div>
                  </div>

                  <button
                    onClick={() => setSelectedSale(null)}
                    className="px-3 py-2 rounded-xl bg-white text-black text-xs font-bold"
                  >
                    Cerrar
                  </button>
                </div>

                <pre className="bg-zinc-900 rounded-2xl p-3 text-xs whitespace-pre-wrap overflow-auto max-h-56">
                  {buildTicket(selectedSale)}
                </pre>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}