
import { useEffect, useState } from 'react';

import {
  collection,
  onSnapshot,
  addDoc,
  serverTimestamp,
  getFirestore,
} from 'firebase/firestore';

import { salesmanAuth } from '../services/firebase';

import {
  Plus,
  Trash2,
  RefreshCw,
  Package,
  Send,
  RotateCcw,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';

const db = getFirestore(salesmanAuth.app);

const emptyProduct = () => ({
  productId: '',
  unitType: 'bottles',
  cartons: '',
  bottles: '',
});

export default function SalesmanReplacements({ salesmanProfile }) {
  const [products, setProducts] = useState([]);

  const [shopkeeperName, setShopkeeperName] = useState('');
  const [shopkeeperPhone, setShopkeeperPhone] = useState('');
  const [shopAddress, setShopAddress] = useState('');

  const [returnedProducts, setReturnedProducts] = useState([
    emptyProduct(),
  ]);

  const [replacementProducts, setReplacementProducts] = useState([
    emptyProduct(),
  ]);

  const [reason, setReason] = useState('');

  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'products'),
      (snapshot) => {
        setProducts(
          snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }))
        );
        setPageLoading(false);
      },
      (err) => {
        console.error('Products loading error:', err);
        setError('Products load nahi ho sake.');
        setPageLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  function updateProductRow(type, index, field, value) {
    const setter =
      type === 'returned'
        ? setReturnedProducts
        : setReplacementProducts;

    setter((previous) =>
      previous.map((item, i) =>
        i === index ? { ...item, [field]: value } : item
      )
    );
  }

  function addProductRow(type) {
    const setter =
      type === 'returned'
        ? setReturnedProducts
        : setReplacementProducts;

    setter((previous) => {
      if (previous.length >= 10) return previous;
      return [...previous, emptyProduct()];
    });
  }

  function removeProductRow(type, index) {
    const setter =
      type === 'returned'
        ? setReturnedProducts
        : setReplacementProducts;

    setter((previous) => previous.filter((_, i) => i !== index));
  }

  function getProductQuantity(item) {
    const product = products.find(
      (p) => p.id === item.productId
    );

    const cartons = Number(item.cartons || 0);
    const bottles = Number(item.bottles || 0);

    const bottlesPerCarton = Number(
      product?.bottlesPerCarton || 0
    );

    if (item.unitType !== 'bottles' && bottlesPerCarton <= 0) {
      return null;
    }

    return (
      (item.unitType === 'bottles' ? 0 : cartons * bottlesPerCarton) +
      (item.unitType === 'cartons' ? 0 : bottles)
    );
  }

  function validateProductList(list, label) {
    if (!list.length) {
      return `${label} mein kam az kam aik product zaroor add karein.`;
    }

    if (list.length > 10) {
      return `${label} mein maximum 10 products add kar sakte hain.`;
    }

    for (const item of list) {
      if (!item.productId) {
        return `${label}: Har row mein product select karein.`;
      }

      const cartons = Number(item.cartons || 0);
      const bottles = Number(item.bottles || 0);

      if (
        !Number.isInteger(cartons) ||
        !Number.isInteger(bottles) ||
        cartons < 0 ||
        bottles < 0
      ) {
        return `${label}: Quantity positive whole numbers honi chahiye.`;
      }

      if (
        item.unitType === 'bottles' &&
        bottles <= 0
      ) {
        return `${label}: Bottles ki quantity enter karein.`;
      }

      if (
        item.unitType === 'cartons' &&
        cartons <= 0
      ) {
        return `${label}: Cartons ki quantity enter karein.`;
      }

      if (
        item.unitType === 'both' &&
        cartons + bottles <= 0
      ) {
        return `${label}: Cartons ya bottles ki quantity enter karein.`;
      }

      const quantity = getProductQuantity(item);

      if (quantity === null) {
        return `${label}: Is product ka bottlesPerCarton record available nahi.`;
      }

      if (!Number.isInteger(quantity) || quantity <= 0) {
        return `${label}: Total bottle quantity valid nahi hai.`;
      }
    }

    return '';
  }

  function prepareProducts(list) {
    return list.map((item) => {
      const product = products.find(
        (p) => p.id === item.productId
      );

      return {
        productId: product.id,
        productName: product.name,

        // Total bottles: company approval isi quantity ko deduct karegi.
        quantity: getProductQuantity(item),

        // Original salesman-entered quantities.
        unitType: item.unitType,
        cartons:
          item.unitType === 'bottles'
            ? 0
            : Number(item.cartons || 0),
        bottles:
          item.unitType === 'cartons'
            ? 0
            : Number(item.bottles || 0),
      };
    });
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setError('');
    setMessage('');

    if (!salesmanAuth.currentUser) {
      setError('Salesman login dobara check karein.');
      return;
    }

    if (!shopkeeperName.trim()) {
      setError('Shopkeeper name enter karein.');
      return;
    }

    if (!shopkeeperPhone.trim()) {
      setError('Shopkeeper phone number enter karein.');
      return;
    }

    const returnedError = validateProductList(
      returnedProducts,
      'Returned Products'
    );

    if (returnedError) {
      setError(returnedError);
      return;
    }

    const replacementError = validateProductList(
      replacementProducts,
      'Replacement Products'
    );

    if (replacementError) {
      setError(replacementError);
      return;
    }

    if (!reason.trim()) {
      setError('Replacement ki reason enter karein.');
      return;
    }

    const returnedIds = returnedProducts.map(
      (item) => item.productId
    );

    const replacementIds = replacementProducts.map(
      (item) => item.productId
    );

    if (
      new Set(returnedIds).size !== returnedIds.length ||
      new Set(replacementIds).size !== replacementIds.length
    ) {
      setError(
        'Ek hi section mein same product dobara add na karein. Quantity usi row mein update karein.'
      );
      return;
    }

    setLoading(true);

    try {
      const user = salesmanAuth.currentUser;

      await addDoc(collection(db, 'replacementRequests'), {
        salesmanId: user.uid,
        salesmanName: salesmanProfile?.name || '',

        shopkeeperName: shopkeeperName.trim(),
        shopkeeperPhone: shopkeeperPhone.trim(),
        shopAddress: shopAddress.trim(),

        returnedProducts: prepareProducts(returnedProducts),
        replacementProducts: prepareProducts(replacementProducts),

        reason: reason.trim(),
        status: 'pending',
        createdAt: serverTimestamp(),
      });

      setShopkeeperName('');
      setShopkeeperPhone('');
      setShopAddress('');
      setReturnedProducts([emptyProduct()]);
      setReplacementProducts([emptyProduct()]);
      setReason('');

      setMessage('Replacement request successfully submit ho gayi.');
    } catch (err) {
      console.error('Replacement request error:', err);

      setError(
        'Request submit nahi hui. Firestore rules update aur internet connection check karein.'
      );
    } finally {
      setLoading(false);
    }
  }

  function ProductSection({ title, subtitle, type, list, color }) {
    return (
      <div className="card border-0 shadow-sm mb-4">
        <div className={`card-header bg-${color} text-white py-3`}>
          <div className="d-flex align-items-center gap-2">
            {type === 'returned' ? (
              <RotateCcw size={21} />
            ) : (
              <Package size={21} />
            )}

            <div>
              <h5 className="mb-0">{title}</h5>
              <small>{subtitle}</small>
            </div>
          </div>
        </div>

        <div className="card-body">
          {list.map((item, index) => {
            const selectedProduct = products.find(
              (p) => p.id === item.productId
            );

            const bottlesPerCarton = Number(
              selectedProduct?.bottlesPerCarton || 0
            );

            const totalQuantity = item.productId
              ? getProductQuantity(item)
              : 0;

            return (
              <div
                key={index}
                className="border rounded-3 p-3 mb-3"
              >
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <strong>Product {index + 1}</strong>

                  <button
                    type="button"
                    className="btn btn-outline-danger btn-sm"
                    onClick={() => removeProductRow(type, index)}
                    disabled={list.length === 1}
                    title="Remove product"
                  >
                    <Trash2 size={17} />
                  </button>
                </div>

                <div className="row g-3">
                  <div className="col-md-7">
                    <label className="form-label fw-semibold">
                      Select Product
                    </label>

                    <select
                      className="form-select"
                      value={item.productId}
                      onChange={(e) =>
                        updateProductRow(
                          type,
                          index,
                          'productId',
                          e.target.value
                        )
                      }
                      required
                    >
                      <option value="">Select Product</option>

                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-5">
                    <label className="form-label fw-semibold">
                      Quantity Type
                    </label>

                    <select
                      className="form-select"
                      value={item.unitType}
                      onChange={(e) => {
                        const newType = e.target.value;

                        updateProductRow(
                          type,
                          index,
                          'unitType',
                          newType
                        );

                        updateProductRow(
                          type,
                          index,
                          'cartons',
                          ''
                        );

                        updateProductRow(
                          type,
                          index,
                          'bottles',
                          ''
                        );
                      }}
                    >
                      <option value="bottles">Bottles Only</option>
                      <option value="cartons">Cartons Only</option>
                      <option value="both">Both</option>
                    </select>
                  </div>

                  {item.unitType !== 'bottles' && (
                    <div className="col-md-6">
                      <label className="form-label fw-semibold">
                        Cartons
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="1"
                        className="form-control"
                        placeholder="Enter cartons"
                        value={item.cartons}
                        onChange={(e) =>
                          updateProductRow(
                            type,
                            index,
                            'cartons',
                            e.target.value
                          )
                        }
                      />

                      {selectedProduct && (
                        <small className="text-muted">
                          1 carton = {bottlesPerCarton} bottles
                        </small>
                      )}
                    </div>
                  )}

                  {item.unitType !== 'cartons' && (
                    <div className="col-md-6">
                      <label className="form-label fw-semibold">
                        Bottles
                      </label>

                      <input
                        type="number"
                        min="0"
                        step="1"
                        className="form-control"
                        placeholder="Enter bottles"
                        value={item.bottles}
                        onChange={(e) =>
                          updateProductRow(
                            type,
                            index,
                            'bottles',
                            e.target.value
                          )
                        }
                      />
                    </div>
                  )}

                  {item.productId && totalQuantity !== null && (
                    <div className="col-12">
                      <div className="alert alert-info py-2 mb-0">
                        <strong>
                          Total quantity: {totalQuantity} bottles
                        </strong>
                        {item.unitType !== 'bottles' &&
                          bottlesPerCarton <= 0 && (
                            <div className="text-danger small">
                              Is product ka bottlesPerCarton set nahi hai.
                            </div>
                          )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          <button
            type="button"
            className={`btn btn-outline-${color}`}
            onClick={() => addProductRow(type)}
            disabled={list.length >= 10}
          >
            <Plus size={17} className="me-1" />
            Add Another Product
          </button>

          <small className="text-muted d-block mt-2">
            Maximum 10 products per section.
          </small>
        </div>
      </div>
    );
  }

  if (pageLoading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-success" />
        <p className="mt-3">Loading products...</p>
      </div>
    );
  }

  return (
    <div>
      <div className="d-flex align-items-center gap-3 mb-4">
        <div className="bg-success text-white rounded-3 p-3">
          <RefreshCw size={27} />
        </div>

        <div>
          <h3 className="fw-bold mb-1">Replacement Request</h3>
          <p className="text-muted mb-0">
            Create an independent shopkeeper replacement request.
          </p>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger d-flex gap-2">
          <AlertCircle size={20} />
          {error}
        </div>
      )}

      {message && (
        <div className="alert alert-success d-flex gap-2">
          <CheckCircle size={20} />
          {message}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="card border-0 shadow-sm mb-4">
          <div className="card-header bg-white py-3">
            <h5 className="mb-0 fw-bold">Shopkeeper Details</h5>
          </div>

          <div className="card-body">
            <div className="row g-3">
              <div className="col-md-6">
                <label className="form-label fw-semibold">
                  Shopkeeper Name *
                </label>

                <input
                  type="text"
                  className="form-control"
                  placeholder="Enter shopkeeper name"
                  value={shopkeeperName}
                  onChange={(e) => setShopkeeperName(e.target.value)}
                  required
                />
              </div>

              <div className="col-md-6">
                <label className="form-label fw-semibold">
                  Phone Number *
                </label>

                <input
                  type="tel"
                  className="form-control"
                  placeholder="Enter phone number"
                  value={shopkeeperPhone}
                  onChange={(e) => setShopkeeperPhone(e.target.value)}
                  required
                />
              </div>

              <div className="col-12">
                <label className="form-label fw-semibold">
                  Shop Address
                </label>

                <textarea
                  className="form-control"
                  rows="2"
                  placeholder="Enter shop address"
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        <ProductSection
          title="Products Received Back"
          subtitle="Products jo shopkeeper se wapas liye ja rahe hain"
          type="returned"
          list={returnedProducts}
          color="warning"
        />

        <ProductSection
          title="Replacement Products"
          subtitle="Products jo shopkeeper ko diye jayenge"
          type="replacement"
          list={replacementProducts}
          color="success"
        />

        <div className="card border-0 shadow-sm mb-4">
          <div className="card-body">
            <label className="form-label fw-bold">
              Replacement Reason *
            </label>

            <textarea
              className="form-control"
              rows="4"
              placeholder="Example: Expiry, damaged product, quality issue..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="d-flex justify-content-end mb-5">
          <button
            type="submit"
            className="btn btn-success btn-lg px-5"
            disabled={loading || products.length === 0}
          >
            {loading ? (
              <>
                <span className="spinner-border spinner-border-sm me-2" />
                Submitting...
              </>
            ) : (
              <>
                <Send size={18} className="me-2" />
                Submit Replacement Request
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
