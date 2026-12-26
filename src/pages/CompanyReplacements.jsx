
import { useEffect, useState } from 'react';

import {
  collection,
  onSnapshot,
  doc,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';

import {
  RefreshCw,
  CheckCircle,
  XCircle,
  Clock,
  Package,
  User,
  Phone,
  MapPin,
  CalendarDays,
  MessageSquare,
  AlertCircle,
  RotateCcw,
  Truck,
} from 'lucide-react';

import { auth, db } from '../services/firebase';

function formatDate(value) {
  if (!value) return 'N/A';

  if (value?.toDate) {
    return value.toDate().toLocaleString();
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleString();
}

function getStatusClass(status) {
  if (status === 'approved') return 'bg-success';
  if (status === 'rejected') return 'bg-danger';

  return 'bg-warning text-dark';
}

function getReturnedProducts(request) {
  if (Array.isArray(request.returnedProducts)) {
    return request.returnedProducts;
  }

  if (request.oldProductId) {
    return [{
      productId: request.oldProductId,
      productName: request.oldProductName || 'Unknown Product',
      quantity: request.oldQuantity || 0,
    }];
  }

  return [];
}

function getReplacementProducts(request) {
  if (Array.isArray(request.replacementProducts)) {
    return request.replacementProducts;
  }

  if (request.newProductId) {
    return [{
      productId: request.newProductId,
      productName: request.newProductName || 'Unknown Product',
      quantity: request.newQuantity || 0,
    }];
  }

  return [];
}

// QUANTITY DISPLAY
function getQuantityDetails(item) {
  const quantity = Number(item.quantity || 0);

  // OLD REQUEST
  if (!item.unitType) {
    return {
      type: 'Old Record',
      cartons: null,
      bottles: null,
      total: quantity,
    };
  }

  const cartons = Number(item.cartons || 0);
  const bottles = Number(item.bottles || 0);

  let type = 'Bottles Only';

  if (item.unitType === 'cartons') {
    type = 'Cartons Only';
  } else if (item.unitType === 'both') {
    type = 'Cartons + Bottles';
  }

  return {
    type,
    cartons,
    bottles,
    total: quantity,
  };
}

// FORMAT STOCK
function getProductStock(product) {
  const perCarton = Number(product.bottlesPerCarton);

  const totalBottles = Number(
    product.totalBottles ??
    (
      Number.isFinite(Number(product.cartons)) &&
      Number.isInteger(perCarton) &&
      perCarton > 0
        ? Number(product.cartons) * perCarton
        : NaN
    )
  );

  return {
    totalBottles,
    perCarton,
  };
}

function ProductQuantityCard({ item, index, color }) {
  const details = getQuantityDetails(item);

  return (
    <div className="bg-white rounded p-3 mb-2">
      <div className="fw-semibold">
        {item.productName || 'Unknown Product'}
      </div>

      <small className="text-secondary">
        Product {index + 1}
      </small>

      <div className="mt-2">
        <span className={`badge ${color}`}>
          {details.type}
        </span>
      </div>

      {details.cartons !== null && details.cartons > 0 && (
        <div className="small mt-2">
          <strong>Cartons:</strong> {details.cartons}
        </div>
      )}

      {details.bottles !== null && details.bottles > 0 && (
        <div className="small mt-1">
          <strong>Bottles:</strong> {details.bottles}
        </div>
      )}

      <div className="d-flex justify-content-between align-items-center border-top mt-2 pt-2">
        <small className="text-secondary">
          Total Quantity
        </small>

        <strong className="text-dark">
          {details.total} Bottles
        </strong>
      </div>
    </div>
  );
}

export default function CompanyReplacements() {
  const [requests, setRequests] = useState([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [busyId, setBusyId] = useState('');

  const [rejectingId, setRejectingId] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');

  // LOAD REQUESTS
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, 'replacementRequests'),

      (snapshot) => {
        const records = snapshot.docs.map((item) => ({
          ...item.data(),
          id: item.id,
        }));

        records.sort((a, b) => {
          const dateA = a.createdAt?.toMillis
            ? a.createdAt.toMillis()
            : new Date(a.createdAt || 0).getTime();

          const dateB = b.createdAt?.toMillis
            ? b.createdAt.toMillis()
            : new Date(b.createdAt || 0).getTime();

          return dateB - dateA;
        });

        setRequests(records);
        setLoading(false);
      },

      (err) => {
        console.error('Replacement loading error:', err);

        setError(
          `Replacement requests load nahi huay: ${err.message}`
        );

        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // APPROVE REPLACEMENT
  async function approveReplacement(requestId) {
    if (busyId) return;

    const user = auth.currentUser;

    if (!user) {
      setError('Company login dobara karein.');
      return;
    }

    if (
      !window.confirm(
        'Kya aap is replacement ko approve karna chahte hain? Sirf replacement products ka total bottle stock deduct hoga.'
      )
    ) {
      return;
    }

    setBusyId(requestId);
    setError('');
    setSuccess('');

    try {
      await runTransaction(db, async (transaction) => {
        const requestRef = doc(
          db,
          'replacementRequests',
          requestId
        );

        const requestSnap = await transaction.get(requestRef);

        if (!requestSnap.exists()) {
          throw new Error('Replacement request nahi mili.');
        }

        const request = requestSnap.data();

        if (request.status !== 'pending') {
          throw new Error(
            'Yeh request pehle hi review ho chuki hai.'
          );
        }

        const replacementProducts =
          getReplacementProducts(request);

        if (
          !Array.isArray(replacementProducts) ||
          replacementProducts.length === 0
        ) {
          throw new Error(
            'Replacement products ki list empty hai.'
          );
        }

        // GROUP SAME PRODUCT QUANTITIES
        const groupedProducts = new Map();

        for (const item of replacementProducts) {
          const quantity = Number(item.quantity);

          if (
            !item.productId ||
            !Number.isInteger(quantity) ||
            quantity <= 0
          ) {
            throw new Error(
              'Replacement product ki ID ya total bottle quantity sahi nahi hai.'
            );
          }

          const previousQuantity =
            groupedProducts.get(item.productId)?.quantity || 0;

          groupedProducts.set(item.productId, {
            productId: item.productId,
            productName: item.productName || 'Unknown Product',
            quantity: previousQuantity + quantity,
          });
        }

        // READ ALL PRODUCTS BEFORE WRITING
        const productReads = await Promise.all(
          Array.from(groupedProducts.values()).map(
            async (item) => {
              const productRef = doc(
                db,
                'products',
                item.productId
              );

              const productSnap = await transaction.get(productRef);

              return {
                item,
                productRef,
                productSnap,
              };
            }
          )
        );

        const stockUpdates = [];

        // VALIDATE ALL STOCK
        for (const result of productReads) {
          const {
            item,
            productRef,
            productSnap,
          } = result;

          if (!productSnap.exists()) {
            throw new Error(
              `${item.productName} product database mein nahi mila.`
            );
          }

          const product = productSnap.data();

          const { totalBottles, perCarton } =
            getProductStock(product);

          if (
            !Number.isInteger(totalBottles) ||
            totalBottles < 0
          ) {
            throw new Error(
              `${product.name || item.productName} ka stock record sahi nahi hai.`
            );
          }

          if (totalBottles < item.quantity) {
            throw new Error(
              `${product.name || item.productName} ka stock kam hai. Available: ${totalBottles} bottles. Required: ${item.quantity} bottles.`
            );
          }

          const remainingStock =
            totalBottles - item.quantity;

          const stockUpdate = {
            totalBottles: remainingStock,
          };

          if (
            Number.isInteger(perCarton) &&
            perCarton > 0
          ) {
            stockUpdate.cartons = Math.floor(
              remainingStock / perCarton
            );
          }

          stockUpdates.push({
            productRef,
            stockUpdate,
          });
        }

        // APPLY STOCK DEDUCTIONS
        for (const item of stockUpdates) {
          transaction.update(
            item.productRef,
            item.stockUpdate
          );
        }

        // APPROVE IN SAME TRANSACTION
        transaction.update(requestRef, {
          status: 'approved',
          reviewedAt: serverTimestamp(),
          reviewedBy: user.uid,
        });
      });

      setSuccess(
        'Replacement approve ho gaya. Sirf replacement products ka total bottle stock deduct hua.'
      );
    } catch (err) {
      console.error('Replacement approval error:', err);

      setError(
        err.message || 'Replacement approve nahi ho saka.'
      );
    } finally {
      setBusyId('');
    }
  }

  // OPEN REJECTION FORM
  function openRejectForm(requestId) {
    setRejectingId(requestId);
    setRejectionReason('');
    setError('');
    setSuccess('');
  }

  // REJECT REPLACEMENT
  async function rejectReplacement(requestId) {
    if (busyId) return;

    const reason = rejectionReason.trim();

    if (!reason) {
      setError('Rejection ki wajah likhna zaroori hai.');
      return;
    }

    const user = auth.currentUser;

    if (!user) {
      setError('Company login dobara karein.');
      return;
    }

    setBusyId(requestId);
    setError('');
    setSuccess('');

    try {
      await runTransaction(db, async (transaction) => {
        const requestRef = doc(
          db,
          'replacementRequests',
          requestId
        );

        const requestSnap = await transaction.get(requestRef);

        if (!requestSnap.exists()) {
          throw new Error('Replacement request nahi mili.');
        }

        const request = requestSnap.data();

        if (request.status !== 'pending') {
          throw new Error(
            'Yeh request pehle hi review ho chuki hai.'
          );
        }

        // NO STOCK CHANGES ON REJECTION
        transaction.update(requestRef, {
          status: 'rejected',
          rejectionReason: reason,
          reviewedAt: serverTimestamp(),
          reviewedBy: user.uid,
        });
      });

      setRejectingId('');
      setRejectionReason('');

      setSuccess(
        'Replacement request reject ho gayi. Stock mein koi tabdeeli nahi hui.'
      );
    } catch (err) {
      console.error('Replacement rejection error:', err);

      setError(
        err.message || 'Request reject nahi ho saki.'
      );
    } finally {
      setBusyId('');
    }
  }

  const pendingCount = requests.filter(
    (item) => item.status === 'pending'
  ).length;

  const approvedCount = requests.filter(
    (item) => item.status === 'approved'
  ).length;

  const rejectedCount = requests.filter(
    (item) => item.status === 'rejected'
  ).length;

  return (
    <div className="container-fluid py-2">

      {/* HEADER */}
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-3 mb-4">
        <div>
          <h2 className="fw-bold mb-1">
            <RefreshCw
              size={27}
              className="me-2 text-success"
            />
            Replacement Management
          </h2>

          <p className="text-secondary mb-0">
            Salesmen ki independent replacement requests review aur manage karein.
          </p>
        </div>

        <span className="badge bg-dark fs-6 px-3 py-2">
          {requests.length} Total Requests
        </span>
      </div>

      {/* SUMMARY CARDS */}
      <div className="row g-3 mb-4">
        <div className="col-12 col-md-4">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-secondary small">
                Pending Requests
              </div>

              <h2 className="fw-bold text-warning mb-0">
                {pendingCount}
              </h2>

              <Clock className="text-warning mt-2" />
            </div>
          </div>
        </div>

        <div className="col-12 col-md-4">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-secondary small">
                Approved Requests
              </div>

              <h2 className="fw-bold text-success mb-0">
                {approvedCount}
              </h2>

              <CheckCircle className="text-success mt-2" />
            </div>
          </div>
        </div>

        <div className="col-12 col-md-4">
          <div className="card border-0 shadow-sm h-100">
            <div className="card-body">
              <div className="text-secondary small">
                Rejected Requests
              </div>

              <h2 className="fw-bold text-danger mb-0">
                {rejectedCount}
              </h2>

              <XCircle className="text-danger mt-2" />
            </div>
          </div>
        </div>
      </div>

      {/* MESSAGES */}
      {error && (
        <div className="alert alert-danger">
          <AlertCircle size={18} className="me-2" />
          {error}
        </div>
      )}

      {success && (
        <div className="alert alert-success">
          <CheckCircle size={18} className="me-2" />
          {success}
        </div>
      )}

      {/* LOADING */}
      {loading && (
        <div className="text-center py-5">
          <div className="spinner-border text-success" />
          <p className="mt-2">
            Loading replacement requests...
          </p>
        </div>
      )}

      {/* EMPTY STATE */}
      {!loading && requests.length === 0 && (
        <div className="card border-0 shadow-sm">
          <div className="card-body text-center py-5">
            <Package
              size={45}
              className="text-secondary mb-3"
            />

            <h5>No Replacement Requests</h5>

            <p className="text-secondary mb-0">
              Abhi tak kisi salesman ne replacement request submit nahi ki.
            </p>
          </div>
        </div>
      )}

      {/* REQUEST LIST */}
      <div className="row g-4">
        {requests.map((request) => {
          const returnedProducts =
            getReturnedProducts(request);

          const replacementProducts =
            getReplacementProducts(request);

          return (
            <div className="col-12" key={request.id}>
              <div className="card border-0 shadow-sm">

                {/* CARD HEADER */}
                <div className="card-header bg-white d-flex justify-content-between align-items-center flex-wrap gap-2 py-3">
                  <div>
                    <span className="fw-bold">
                      Replacement Request
                    </span>

                    <small className="text-secondary d-block">
                      ID: {request.id}
                    </small>
                  </div>

                  <span
                    className={`badge ${getStatusClass(request.status)} px-3 py-2`}
                  >
                    {request.status?.toUpperCase()}
                  </span>
                </div>

                <div className="card-body">
                  <div className="row g-4">

                    {/* SHOPKEEPER */}
                    <div className="col-12 col-lg-4">
                      <h6 className="fw-bold mb-3">
                        <User
                          size={18}
                          className="me-2 text-success"
                        />
                        Shopkeeper Information
                      </h6>

                      <p className="mb-2">
                        <strong>Name:</strong>{' '}
                        {request.shopkeeperName || 'N/A'}
                      </p>

                      <p className="mb-2">
                        <Phone
                          size={15}
                          className="me-2 text-secondary"
                        />
                        {request.shopkeeperPhone || 'N/A'}
                      </p>

                      <p className="mb-2">
                        <MapPin
                          size={15}
                          className="me-2 text-secondary"
                        />
                        {request.shopAddress || 'N/A'}
                      </p>

                      <hr />

                      <h6 className="fw-bold mb-3">
                        Salesman Information
                      </h6>

                      <p className="mb-2">
                        <strong>Name:</strong>{' '}
                        {request.salesmanName || 'N/A'}
                      </p>

                      <p className="mb-0">
                        <strong>Salesman ID:</strong>
                        <small className="d-block text-secondary text-break">
                          {request.salesmanId || 'N/A'}
                        </small>
                      </p>
                    </div>

                    {/* RETURNED PRODUCTS */}
                    <div className="col-12 col-lg-4">
                      <div className="p-3 rounded bg-warning bg-opacity-10 h-100">
                        <h6 className="fw-bold text-dark mb-3">
                          <RotateCcw
                            size={19}
                            className="me-2 text-warning"
                          />
                          Returned Products
                        </h6>

                        {returnedProducts.length === 0 ? (
                          <p className="text-secondary mb-0">
                            No returned products.
                          </p>
                        ) : (
                          returnedProducts.map((item, index) => (
                            <ProductQuantityCard
                              key={`${item.productId}-${index}`}
                              item={item}
                              index={index}
                              color="bg-warning text-dark"
                            />
                          ))
                        )}

                        <div className="small text-secondary mt-3">
                          Returned products ka stock automatically increase nahi hoga.
                        </div>
                      </div>
                    </div>

                    {/* REPLACEMENT PRODUCTS */}
                    <div className="col-12 col-lg-4">
                      <div className="p-3 rounded bg-success bg-opacity-10 h-100">
                        <h6 className="fw-bold text-success mb-3">
                          <Truck
                            size={19}
                            className="me-2"
                          />
                          Replacement Products
                        </h6>

                        {replacementProducts.length === 0 ? (
                          <p className="text-secondary mb-0">
                            No replacement products.
                          </p>
                        ) : (
                          replacementProducts.map((item, index) => (
                            <ProductQuantityCard
                              key={`${item.productId}-${index}`}
                              item={item}
                              index={index}
                              color="bg-success"
                            />
                          ))
                        )}

                        <div className="small text-success mt-3">
                          Approval par sirf in products ki total bottle quantity stock se deduct hogi.
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* REASON AND DATE */}
                  <div className="row g-3 mt-2">
                    <div className="col-12 col-md-7">
                      <h6 className="fw-bold">
                        <MessageSquare
                          size={18}
                          className="me-2 text-success"
                        />
                        Replacement Reason
                      </h6>

                      <div className="bg-light rounded p-3">
                        {request.reason || 'No reason provided.'}
                      </div>
                    </div>

                    <div className="col-12 col-md-5">
                      <h6 className="fw-bold">
                        <CalendarDays
                          size={18}
                          className="me-2 text-success"
                        />
                        Request Information
                      </h6>

                      <p className="small text-secondary mb-1">
                        <strong>Request Date:</strong>
                      </p>

                      <p className="small mb-2">
                        {formatDate(request.createdAt)}
                      </p>

                      {request.reviewedAt && (
                        <>
                          <p className="small text-secondary mb-1">
                            <strong>Reviewed Date:</strong>
                          </p>

                          <p className="small mb-0">
                            {formatDate(request.reviewedAt)}
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  {/* REJECTION REASON */}
                  {request.status === 'rejected' && (
                    <div className="alert alert-danger mt-3 mb-0">
                      <strong>Company Rejection Reason:</strong>

                      <p className="mb-0 mt-1">
                        {request.rejectionReason || 'No reason provided.'}
                      </p>
                    </div>
                  )}

                  {/* ACTIONS */}
                  {request.status === 'pending' && (
                    <div className="border-top mt-4 pt-3">
                      {rejectingId === request.id ? (
                        <div className="bg-light rounded p-3">
                          <label className="form-label fw-bold">
                            Rejection Reason
                          </label>

                          <textarea
                            className="form-control mb-3"
                            rows="3"
                            placeholder="Request reject karne ki wajah likhein..."
                            value={rejectionReason}
                            onChange={(e) =>
                              setRejectionReason(e.target.value)
                            }
                          />

                          <div className="d-flex gap-2 flex-wrap">
                            <button
                              type="button"
                              className="btn btn-danger"
                              disabled={Boolean(busyId)}
                              onClick={() =>
                                rejectReplacement(request.id)
                              }
                            >
                              {busyId === request.id
                                ? 'Processing...'
                                : 'Confirm Rejection'}
                            </button>

                            <button
                              type="button"
                              className="btn btn-outline-secondary"
                              disabled={Boolean(busyId)}
                              onClick={() => {
                                setRejectingId('');
                                setRejectionReason('');
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="d-flex gap-2 flex-wrap">
                          <button
                            type="button"
                            className="btn btn-success"
                            disabled={Boolean(busyId)}
                            onClick={() =>
                              approveReplacement(request.id)
                            }
                          >
                            <CheckCircle
                              size={17}
                              className="me-1"
                            />

                            {busyId === request.id
                              ? 'Processing...'
                              : 'Approve Replacement'}
                          </button>

                          <button
                            type="button"
                            className="btn btn-outline-danger"
                            disabled={Boolean(busyId)}
                            onClick={() =>
                              openRejectForm(request.id)
                            }
                          >
                            <XCircle
                              size={17}
                              className="me-1"
                            />

                            Reject Request
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
