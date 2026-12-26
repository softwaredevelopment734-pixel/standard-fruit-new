
import { useEffect, useState } from 'react';

import {
  collection,
  onSnapshot,
  query,
  where,
  addDoc,
  serverTimestamp,
  getFirestore,
} from 'firebase/firestore';

import { salesmanAuth } from '../services/firebase';

import {
  ClipboardList,
  Package,
  Clock,
  CheckCircle,
  XCircle,
  Trash2,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';

const db = getFirestore(salesmanAuth.app);

function getToday() {
  const date = new Date();

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function getStock(product) {
  return Number(
    product.totalBottles ??
    Number(product.cartons || 0) *
    Number(product.bottlesPerCarton || 1)
  );
}

function money(value) {
  return `Rs. ${Number(value || 0).toLocaleString()}`;
}

function getOrderItems(order) {
  if (Array.isArray(order.items) && order.items.length > 0) {
    return order.items.map((item, index) => ({
      productId: item.productId || '',
      productName: item.productName || 'Product',
      quantity: Number(item.quantity ?? item.unitQuantity ?? 0),
      key: `${item.productId || item.productName}-${index}`,
    }));
  }

  if (order.productName) {
    return [{
      productId: order.productId || '',
      productName: order.productName,
      quantity: Number(order.quantity || 0),
      key: order.productId || order.productName,
    }];
  }

  return [];
}

function statusBadge(status) {
  if (status === 'confirmed' || status === 'approved') {
    return (
      <span className="badge bg-success">
        <CheckCircle size={13} className="me-1" />
        {status === 'approved' ? 'Approved' : 'Confirmed'}
      </span>
    );
  }

  if (status === 'rejected') {
    return (
      <span className="badge bg-danger">
        <XCircle size={13} className="me-1" />
        Rejected
      </span>
    );
  }

  return (
    <span className="badge bg-warning text-dark">
      <Clock size={13} className="me-1" />
      Pending
    </span>
  );
}

export default function SalesmanOrders({ salesmanProfile }) {
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [replacementRequests, setReplacementRequests] = useState([]);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');

  const [productId, setProductId] = useState('');
  const [unit, setUnit] = useState('bottle');
  const [quantity, setQuantity] = useState('');
  const [salePrice, setSalePrice] = useState('');

  const [items, setItems] = useState([]);

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [oldProductId, setOldProductId] = useState('');
  const [oldQuantity, setOldQuantity] = useState('');
  const [newProductId, setNewProductId] = useState('');
  const [newQuantity, setNewQuantity] = useState('');
  const [replacementReason, setReplacementReason] = useState('');

  const [loading, setLoading] = useState(false);
  const [replacementLoading, setReplacementLoading] = useState(false);

  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [replacementMessage, setReplacementMessage] = useState('');
  const [replacementError, setReplacementError] = useState('');

  // PRODUCTS LISTENER
  useEffect(() => {
    return onSnapshot(
      collection(db, 'products'),
      snapshot => {
        setProducts(
          snapshot.docs.map(item => ({
            ...item.data(),
            id: item.id,
          }))
        );
      },
      err => setError(`Products load nahi huay: ${err.message}`)
    );
  }, []);

  // SALESMAN ORDERS LISTENER
  useEffect(() => {
    if (!salesmanProfile?.id) return;

    const ordersQuery = query(
      collection(db, 'orders'),
      where('salesmanId', '==', salesmanProfile.id)
    );

    return onSnapshot(
      ordersQuery,
      snapshot => {
        const records = snapshot.docs.map(item => ({
          ...item.data(),
          id: item.id,
        }));

        records.sort((a, b) =>
          String(b.orderDate || '').localeCompare(
            String(a.orderDate || '')
          )
        );

        setOrders(records);
      },
      err => setError(`Orders load nahi huay: ${err.message}`)
    );
  }, [salesmanProfile?.id]);

  // REPLACEMENT REQUESTS LISTENER
  useEffect(() => {
    if (!salesmanProfile?.id) return;

    const requestsQuery = query(
      collection(db, 'replacementRequests'),
      where('salesmanId', '==', salesmanProfile.id)
    );

    return onSnapshot(
      requestsQuery,
      snapshot => {
        const records = snapshot.docs.map(item => ({
          ...item.data(),
          id: item.id,
        }));

        records.sort((a, b) => {
          const dateA = a.createdAt?.seconds || 0;
          const dateB = b.createdAt?.seconds || 0;

          return dateB - dateA;
        });

        setReplacementRequests(records);
      },
      err => setReplacementError(
        `Replacement requests load nahi huay: ${err.message}`
      )
    );
  }, [salesmanProfile?.id]);

  const selectedProduct = products.find(p => p.id === productId);

  const perCarton = Number(
    selectedProduct?.bottlesPerCarton || 0
  );

  const totalAmount = items.reduce(
    (sum, item) => sum + item.totalAmount,
    0
  );

  const oldOrderItems = selectedOrder
    ? getOrderItems(selectedOrder)
    : [];

  const selectedOldItem = oldOrderItems.find(
    item => item.productId === oldProductId
  );

  const selectedNewProduct = products.find(
    p => p.id === newProductId
  );

  function resetProduct() {
    setProductId('');
    setUnit('bottle');
    setQuantity('');
    setSalePrice('');
  }

  // ADD ORDER PRODUCT
  function addProduct() {
    setError('');
    setMessage('');

    const qty = Number(quantity);
    const price = Number(salePrice);

    const multiplier = unit === 'carton' ? perCarton : 1;

    if (
      !selectedProduct ||
      !Number.isInteger(qty) ||
      qty <= 0 ||
      !Number.isFinite(price) ||
      price <= 0 ||
      !Number.isInteger(multiplier) ||
      multiplier <= 0
    ) {
      setError(
        'Product, quantity aur price sahi enter karo. Carton ke liye bottles per carton bhi zaroori hain.'
      );

      return;
    }

    if (items.some(item => item.productId === productId)) {
      setError(
        'Yeh product list mein hai. Pehle remove karke dobara add karo.'
      );

      return;
    }

    const bottles = qty * multiplier;

    if (
      !Number.isInteger(getStock(selectedProduct)) ||
      bottles > getStock(selectedProduct)
    ) {
      setError('Is product ka stock kam hai.');
      return;
    }

    setItems(current => [
      ...current,
      {
        productId,
        productName: selectedProduct.name,
        unit,
        unitQuantity: qty,
        bottlesPerCarton: perCarton || null,
        quantity: bottles,
        salePrice: price,
        totalAmount: Math.round(qty * price * 100) / 100,
      },
    ]);

    resetProduct();
  }

  // SUBMIT ORDER
  async function handleSubmit(event) {
    event.preventDefault();

    if (loading) return;

    setError('');
    setMessage('');

    if (
      !salesmanProfile?.id ||
      !salesmanProfile?.name ||
      !customerName.trim() ||
      !customerPhone.trim() ||
      !customerAddress.trim() ||
      items.length === 0
    ) {
      setError(
        'Customer ki details bharo aur kam az kam ek product add karo.'
      );

      return;
    }

    for (const item of items) {
      const product = products.find(
        p => p.id === item.productId
      );

      if (
        !product ||
        !Number.isInteger(getStock(product)) ||
        item.quantity > getStock(product)
      ) {
        setError(
          `${item.productName} ka stock kam hai. List update karo.`
        );

        return;
      }
    }

    setLoading(true);

    try {
      await addDoc(collection(db, 'orders'), {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerAddress: customerAddress.trim(),

        items,

        totalAmount: Math.round(totalAmount * 100) / 100,

        salesmanId: salesmanProfile.id,
        salesmanName: salesmanProfile.name,

        status: 'pending',

        orderDate: getToday(),
        createdAt: serverTimestamp(),
      });

      setCustomerName('');
      setCustomerPhone('');
      setCustomerAddress('');
      setItems([]);

      resetProduct();

      setMessage(
        'Order submit ho gaya. Company approval ka intezar hai.'
      );
    } catch (err) {
      setError(`Order submit nahi hua: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  // OPEN REPLACEMENT FORM
  function openReplacementForm(order) {
    setSelectedOrder(order);

    setOldProductId('');
    setOldQuantity('');

    setNewProductId('');
    setNewQuantity('');

    setReplacementReason('');

    setReplacementMessage('');
    setReplacementError('');
  }

  // CLOSE REPLACEMENT FORM
  function closeReplacementForm() {
    setSelectedOrder(null);

    setOldProductId('');
    setOldQuantity('');

    setNewProductId('');
    setNewQuantity('');

    setReplacementReason('');
  }

  // SUBMIT REPLACEMENT REQUEST
  async function handleReplacementSubmit(event) {
    event.preventDefault();

    if (replacementLoading || !selectedOrder) return;

    setReplacementError('');
    setReplacementMessage('');

    const oldQty = Number(oldQuantity);
    const newQty = Number(newQuantity);

    const currentOldItem = oldOrderItems.find(
      item => item.productId === oldProductId
    );

    if (
      !salesmanProfile?.id ||
      !salesmanProfile?.name ||
      !currentOldItem ||
      !selectedNewProduct ||
      !Number.isInteger(oldQty) ||
      oldQty <= 0 ||
      !Number.isInteger(newQty) ||
      newQty <= 0 ||
      oldQty > currentOldItem.quantity ||
      !replacementReason.trim()
    ) {
      setReplacementError(
        'Tamam details sahi enter karo. Original product ki quantity order se zyada nahi ho sakti.'
      );

      return;
    }

    if (selectedOrder.status !== 'confirmed') {
      setReplacementError(
        'Sirf confirmed orders ke liye replacement request bhej sakte ho.'
      );

      return;
    }

    if (!selectedOrder.customerName || !selectedOrder.customerPhone) {
      setReplacementError(
        'Original order mein customer ki details missing hain.'
      );

      return;
    }

    setReplacementLoading(true);

    try {
      await addDoc(
        collection(db, 'replacementRequests'),
        {
          salesmanId: salesmanProfile.id,
          salesmanName: salesmanProfile.name,

          shopkeeperName: selectedOrder.customerName,
          shopkeeperPhone: selectedOrder.customerPhone,
          shopAddress: selectedOrder.customerAddress || '',

          orderId: selectedOrder.id,
          orderDate: selectedOrder.orderDate || '',

          oldProductName: currentOldItem.productName,
          oldProductId: currentOldItem.productId,
          oldQuantity: oldQty,

          newProductName: selectedNewProduct.name,
          newProductId: selectedNewProduct.id,
          newQuantity: newQty,

          reason: replacementReason.trim(),

          status: 'pending',

          createdAt: serverTimestamp(),
        }
      );

      setReplacementMessage(
        'Replacement request company ko submit ho gayi hai.'
      );

      closeReplacementForm();
    } catch (err) {
      setReplacementError(
        `Replacement request submit nahi hui: ${err.message}`
      );
    } finally {
      setReplacementLoading(false);
    }
  }

  return (
    <div className="container-fluid py-4">

      <h2 className="fw-bold">My Orders</h2>

      <p className="text-secondary">
        Submit customer orders, track approval and request product replacements.
      </p>

      {/* ORDER CREATION */}

      <div className="card border-0 shadow-sm p-4 mb-4">

        <h5 className="fw-bold mb-4">
          <ClipboardList size={20} className="me-2" />
          Create New Order
        </h5>

        {message && (
          <div className="alert alert-success">
            {message}
          </div>
        )}

        {error && (
          <div className="alert alert-danger">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>

          <fieldset disabled={loading}>

            <h6 className="fw-bold">
              Customer Information
            </h6>

            <div className="row g-3">

              <div className="col-md-4">
                <label className="form-label">
                  Customer / Shopkeeper Name
                </label>

                <input
                  className="form-control"
                  value={customerName}
                  onChange={e => setCustomerName(e.target.value)}
                  required
                />
              </div>

              <div className="col-md-4">
                <label className="form-label">
                  Phone Number
                </label>

                <input
                  type="tel"
                  className="form-control"
                  value={customerPhone}
                  onChange={e => setCustomerPhone(e.target.value)}
                  required
                />
              </div>

              <div className="col-md-4">
                <label className="form-label">
                  Shop / Customer Address
                </label>

                <input
                  className="form-control"
                  value={customerAddress}
                  onChange={e => setCustomerAddress(e.target.value)}
                  required
                />
              </div>

            </div>

            <hr className="my-4" />

            <h6 className="fw-bold mb-3">
              <Package size={20} className="me-2" />
              Product Information
            </h6>

            <div className="row g-3">

              <div className="col-md-6">
                <label className="form-label">
                  Product
                </label>

                <select
                  className="form-select"
                  value={productId}
                  onChange={e => {
                    setProductId(e.target.value);

                    const p = products.find(
                      item => item.id === e.target.value
                    );

                    setUnit('bottle');

                    setSalePrice(
                      p ? String(p.pricePerBottle || '') : ''
                    );
                  }}
                >
                  <option value="">Choose product</option>

                  {products.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}

                </select>

                {selectedProduct && (
                  <small className="text-secondary">
                    Available: {getStock(selectedProduct)} bottles
                    {perCarton > 0 &&
                      ` · ${perCarton} bottles per carton`}
                  </small>
                )}
              </div>

              <div className="col-md-6">
                <label className="form-label">
                  Unit
                </label>

                <select
                  className="form-select"
                  value={unit}
                  onChange={e => {
                    const next = e.target.value;

                    setUnit(next);

                    setSalePrice(
                      selectedProduct
                        ? String(
                            Number(selectedProduct.pricePerBottle || 0) *
                            (next === 'carton' ? perCarton : 1)
                          )
                        : ''
                    );
                  }}
                >
                  <option value="bottle">Bottle</option>

                  <option
                    value="carton"
                    disabled={
                      !Number.isInteger(perCarton) ||
                      perCarton <= 0
                    }
                  >
                    Carton
                  </option>

                </select>
              </div>

              <div className="col-md-6">
                <label className="form-label">
                  Quantity ({unit === 'carton' ? 'Cartons' : 'Bottles'})
                </label>

                <input
                  type="number"
                  min="1"
                  step="1"
                  className="form-control"
                  value={quantity}
                  onChange={e => setQuantity(e.target.value)}
                />
              </div>

              <div className="col-md-6">
                <label className="form-label">
                  Price Per {unit === 'carton' ? 'Carton' : 'Bottle'}
                </label>

                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  className="form-control"
                  value={salePrice}
                  onChange={e => setSalePrice(e.target.value)}
                />
              </div>

            </div>

            <button
              type="button"
              className="btn btn-outline-success mt-3"
              onClick={addProduct}
            >
              + Add Product
            </button>

            <div className="table-responsive mt-4">

              <table className="table align-middle">

                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Quantity</th>
                    <th>Price / Unit</th>
                    <th>Total</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>

                  {items.map(item => (
                    <tr key={item.productId}>

                      <td>{item.productName}</td>

                      <td>
                        {item.unitQuantity} {item.unit}

                        {item.unit === 'carton' && (
                          <small className="d-block text-secondary">
                            {item.quantity} bottles
                          </small>
                        )}
                      </td>

                      <td>{money(item.salePrice)}</td>

                      <td>{money(item.totalAmount)}</td>

                      <td>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          onClick={() =>
                            setItems(current =>
                              current.filter(
                                p => p.productId !== item.productId
                              )
                            )
                          }
                        >
                          <Trash2 size={15} /> Remove
                        </button>
                      </td>

                    </tr>
                  ))}

                  {items.length === 0 && (
                    <tr>
                      <td colSpan={5} className="text-secondary">
                        No products added yet.
                      </td>
                    </tr>
                  )}

                </tbody>

              </table>

            </div>

            <h5 className="fw-bold">
              Grand Total: {money(totalAmount)}
            </h5>

            <button
              type="submit"
              className="btn btn-success mt-3"
              disabled={loading || items.length === 0}
            >
              {loading ? 'Submitting...' : 'Submit Order'}
            </button>

            <small className="text-secondary d-block mt-2">
              Stock company ki confirmation par deduct hoga.
            </small>

          </fieldset>

        </form>

      </div>

      {/* ORDER HISTORY */}

      <div className="card border-0 shadow-sm p-4 mb-4">

        <h5 className="fw-bold mb-3">
          My Order History
        </h5>

        <div className="table-responsive">

          <table className="table table-hover align-middle">

            <thead>
              <tr>
                <th>Date</th>
                <th>Customer</th>
                <th>Products</th>
                <th>Total</th>
                <th>Status</th>
                <th>Replacement</th>
              </tr>
            </thead>

            <tbody>

              {orders.map(order => (
                <tr key={order.id}>

                  <td>{order.orderDate || '—'}</td>

                  <td>
                    {order.customerName}

                    <small className="d-block text-secondary">
                      {order.customerPhone}
                    </small>
                  </td>

                  <td>
                    {getOrderItems(order).map(item => (
                      <div key={item.key}>
                        {item.productName} — {item.quantity} bottles
                      </div>
                    ))}
                  </td>

                  <td>{money(order.totalAmount)}</td>

                  <td>{statusBadge(order.status)}</td>

                  <td>
                    {order.status === 'confirmed' ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary"
                        onClick={() => openReplacementForm(order)}
                      >
                        <RefreshCw size={14} className="me-1" />
                        Request
                      </button>
                    ) : (
                      <span className="text-secondary small">
                        Confirmed order required
                      </span>
                    )}
                  </td>

                </tr>
              ))}

              {orders.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center text-secondary">
                    No orders yet.
                  </td>
                </tr>
              )}

            </tbody>

          </table>

        </div>

      </div>

      {/* REPLACEMENT REQUEST FORM */}

      {selectedOrder && (
        <div className="card border-0 shadow p-4 mb-4">

          <div className="d-flex justify-content-between align-items-center mb-3">

            <h5 className="fw-bold mb-0">
              <RefreshCw size={20} className="me-2" />
              New Replacement Request
            </h5>

            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={closeReplacementForm}
              disabled={replacementLoading}
            >
              <X size={18} />
            </button>

          </div>

          <div className="alert alert-light border">

            <strong>Original Order:</strong> {selectedOrder.id}

            <br />

            <strong>Shopkeeper:</strong> {selectedOrder.customerName}

            <br />

            <strong>Phone:</strong> {selectedOrder.customerPhone}

            <br />

            <strong>Salesman:</strong> {salesmanProfile?.name}

          </div>

          {replacementError && (
            <div className="alert alert-danger">
              {replacementError}
            </div>
          )}

          <form onSubmit={handleReplacementSubmit}>

            <fieldset disabled={replacementLoading}>

              <div className="row g-3">

                <div className="col-md-6">

                  <label className="form-label fw-semibold">
                    Product To Be Replaced
                  </label>

                  <select
                    className="form-select"
                    value={oldProductId}
                    onChange={e => {
                      setOldProductId(e.target.value);
                      setOldQuantity('');
                    }}
                    required
                  >
                    <option value="">Select original product</option>

                    {oldOrderItems.map(item => (
                      <option
                        key={item.key}
                        value={item.productId}
                        disabled={!item.productId}
                      >
                        {item.productName} ({item.quantity} bottles)
                      </option>
                    ))}

                  </select>

                </div>

                <div className="col-md-6">

                  <label className="form-label fw-semibold">
                    Quantity To Be Replaced (Bottles)
                  </label>

                  <input
                    type="number"
                    min="1"
                    max={selectedOldItem?.quantity || undefined}
                    step="1"
                    className="form-control"
                    value={oldQuantity}
                    onChange={e => setOldQuantity(e.target.value)}
                    required
                  />

                  {selectedOldItem && (
                    <small className="text-secondary">
                      Original order quantity: {selectedOldItem.quantity} bottles
                    </small>
                  )}

                </div>

                <div className="col-md-6">

                  <label className="form-label fw-semibold">
                    New Replacement Product
                  </label>

                  <select
                    className="form-select"
                    value={newProductId}
                    onChange={e => setNewProductId(e.target.value)}
                    required
                  >
                    <option value="">Select new product</option>

                    {products.map(product => (
                      <option
                        key={product.id}
                        value={product.id}
                      >
                        {product.name}
                      </option>
                    ))}

                  </select>

                  {selectedNewProduct && (
                    <small className="text-secondary">
                      Available stock: {getStock(selectedNewProduct)} bottles
                    </small>
                  )}

                </div>

                <div className="col-md-6">

                  <label className="form-label fw-semibold">
                    New Product Quantity (Bottles)
                  </label>

                  <input
                    type="number"
                    min="1"
                    step="1"
                    className="form-control"
                    value={newQuantity}
                    onChange={e => setNewQuantity(e.target.value)}
                    required
                  />

                </div>

                <div className="col-12">

                  <label className="form-label fw-semibold">
                    Reason For Replacement
                  </label>

                  <textarea
                    className="form-control"
                    rows="4"
                    value={replacementReason}
                    onChange={e => setReplacementReason(e.target.value)}
                    placeholder="Replacement ki genuine wajah detail mein likhein..."
                    required
                  />

                </div>

              </div>

              <div className="alert alert-warning mt-3 mb-3">
                <strong>Important:</strong> Company approval se pehle
                replacement final nahi hoga. Abhi stock mein koi
                automatic change nahi hoga.
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={replacementLoading}
              >
                <Send size={16} className="me-2" />

                {replacementLoading
                  ? 'Submitting...'
                  : 'Submit Replacement Request'}
              </button>

            </fieldset>

          </form>

        </div>
      )}

      {/* REPLACEMENT HISTORY */}

      <div className="card border-0 shadow-sm p-4">

        <h5 className="fw-bold mb-3">
          <RefreshCw size={20} className="me-2" />
          My Replacement Requests
        </h5>

        {replacementMessage && (
          <div className="alert alert-success">
            {replacementMessage}
          </div>
        )}

        {replacementError && (
          <div className="alert alert-danger">
            {replacementError}
          </div>
        )}

        <div className="table-responsive">

          <table className="table table-hover align-middle">

            <thead>
              <tr>
                <th>Date</th>
                <th>Shopkeeper</th>
                <th>Old Product</th>
                <th>New Product</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Company Remarks</th>
              </tr>
            </thead>

            <tbody>

              {replacementRequests.map(request => (
                <tr key={request.id}>

                  <td>{request.orderDate || '—'}</td>

                  <td>
                    {request.shopkeeperName}

                    <small className="d-block text-secondary">
                      {request.shopkeeperPhone}
                    </small>

                    <small className="d-block text-secondary">
                      Salesman: {request.salesmanName}
                    </small>
                  </td>

                  <td>
                    {request.oldProductName}

                    <small className="d-block text-secondary">
                      {request.oldQuantity} bottles
                    </small>
                  </td>

                  <td>
                    {request.newProductName}

                    <small className="d-block text-secondary">
                      {request.newQuantity} bottles
                    </small>
                  </td>

                  <td>{request.reason}</td>

                  <td>{statusBadge(request.status)}</td>

                  <td>
                    {request.status === 'rejected'
                      ? request.rejectionReason || 'No reason provided'
                      : request.status === 'approved'
                        ? 'Approved by company'
                        : 'Waiting for company decision'}
                  </td>

                </tr>
              ))}

              {replacementRequests.length === 0 && (
                <tr>
                  <td
                    colSpan={7}
                    className="text-center text-secondary py-4"
                  >
                    No replacement requests yet.
                  </td>
                </tr>
              )}

            </tbody>

          </table>

        </div>

      </div>

    </div>
  );
}
