// Orders route definitions with centralized API helper and robust error handling
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Order = require('../models/Order');
const { getIsConnected } = require('../config/db');

// In-memory fallback orders (used when DB not connected)
let memoryOrders = [
  {
    orderId: 'ORD-719283',
    pickupCode: 'PK-402',
    pin: '4829', // 4-digit pickup PIN
    customerName: 'Aarav Sharma',
    phone: '9876543210',
    pickupSlot: '⚡ Instant Express (15-20 Mins)',
    pickupLocation: 'Station 01 — Store Counter Bay A (Indiranagar)',
    paymentMethod: 'UPI / QR Scan at Counter',
    items: [
      {
        id: 'prod-hp-1',
        name: 'Aeroponic Hybrid Cherry Tomatoes',
        price: 65,
        quantity: 2,
        unit: '350 g pod',
        image:
          'https://images.unsplash.com/photo-1546094096-0df4bcaaa337?w=500&q=80',
      },
      {
        id: 'prod-od-1',
        name: 'Zero-Gravity A2 Organic Pure Milk',
        price: 85,
        quantity: 1,
        unit: '1 Litre tetra',
        image:
          'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=500&q=80',
      },
    ],
    totalAmount: 215,
    status: 'Ready for Pickup',
    history: [
      {
        status: 'Received',
        timestamp: new Date(Date.now() - 15 * 60000),
        note: 'Order logged for express pickup',
      },
      {
        status: 'Packing',
        timestamp: new Date(Date.now() - 8 * 60000),
        note: 'Bag assembled in vault',
      },
      {
        status: 'Ready for Pickup',
        timestamp: new Date(),
        note: 'Ready at Bay Counter Bay A',
      },
    ],
    createdAt: new Date().toISOString(),
  },
];

function generate4DigitPin() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

/** GET all orders */
router.get('/', async (req, res) => {
  try {
    const { status, phone } = req.query;
    if (getIsConnected()) {
      const query = {};
      if (status) query.status = status;
      if (phone) query.phone = phone.replace(/\D/g, '').slice(-10);
      const orders = await Order.find(query).sort({ createdAt: -1 });
      return res.json({ success: true, count: orders.length, data: orders });
    }
    // fallback to in‑memory data
    let filtered = [...memoryOrders];
    if (status) filtered = filtered.filter((o) => o.status === status);
    if (phone) {
      const clean = phone.replace(/\D/g, '').slice(-10);
      filtered = filtered.filter((o) => o.phone.includes(clean));
    }
    return res.json({ success: true, count: filtered.length, data: filtered });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/** GET single order by id (orderRef, orderId, pickupCode or MongoDB _id) */
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (getIsConnected()) {
      const order = await Order.findOne({
        $or: [
          { orderRef: id },
          { orderId: id },
          { pickupCode: id },
          ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : []),
        ],
      });
      if (!order) {
        return res.status(404).json({ success: false, message: 'Order not found' });
      }
      return res.json({ success: true, data: order });
    }
    const order = memoryOrders.find(
      (o) =>
        o.orderRef === id ||
        o.orderId === id ||
        o.pickupCode === id ||
        (o._id && String(o._id) === id)
    );
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    return res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/** POST new order */
router.post('/', async (req, res) => {
  try {
    const {
      customerName,
      phone,
      pickupSlot,
      pickupLocation,
      paymentMethod,
      items,
      totalAmount,
    } = req.body;

    if (!customerName || !phone) {
      return res
        .status(400)
        .json({ success: false, message: 'Customer name and phone number are required' });
    }
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: 'Order must contain at least one item' });
    }

    const generatedRef = `ORD-${Math.floor(100000 + Math.random() * 900000)}`;
    const resolvedOrderRef = req.body.orderRef || req.body.orderId || generatedRef;
    const pickupCode = req.body.pickupCode || `PK-${Math.floor(100 + Math.random() * 900)}`;
    const incomingPin = req.body.confirmationPin || req.body.pin;
    const pin = incomingPin && /^\d{4}$/.test(String(incomingPin)) ? String(incomingPin) : generate4DigitPin();
    const cleanPhone = String(phone).replace(/\D/g, '').slice(-10);

    const orderPayload = {
      orderId: resolvedOrderRef,
      orderRef: resolvedOrderRef,
      pickupCode,
      pin,
      confirmationPin: pin,
      customerName,
      phone: cleanPhone,
      pickupSlot: pickupSlot || '⚡ Instant Express (15-20 Mins)',
      pickupLocation: pickupLocation || 'Station 01 — Store Counter Bay A (Indiranagar)',
      paymentMethod: paymentMethod || 'UPI / QR Scan at Counter',
      items,
      totalAmount: Math.round(Number(totalAmount) || 0),
      status: 'Received',
      history: [
        {
          status: 'Received',
          timestamp: new Date(),
          note: 'Order submitted. Zero-G vault team preparing items.',
        },
      ],
    };

    if (getIsConnected()) {
      const newOrder = await Order.create(orderPayload);
      return res.status(201).json({ success: true, message: 'Order created with 4-digit pickup PIN', data: newOrder });
    }
    // DB not ready – inform client to retry
    console.warn('[Orders API] MongoDB not yet connected during order placement.');
    return res.status(503).json({ success: false, retrying: true, message: 'Database server is currently waking up. Please retry.' });
  } catch (error) {
    console.error('Error in POST /api/orders:', error);
    res.status(500).json({ success: false, message: error.message });
  }
});

/** PATCH order status directly (orderRef / orderId / _id) */
router.patch('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, note } = req.body;
    const validStatuses = ['Received', 'Packing', 'Ready for Pickup', 'Ready', 'Completed', 'Cancelled'];
    if (!status || !validStatuses.includes(status)) {
      return res
        .status(400)
        .json({ success: false, message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    if (getIsConnected()) {
      const order = await Order.findOneAndUpdate(
        {
          $or: [
            { orderRef: id },
            { orderId: id },
            { pickupCode: id },
            ...(mongoose.isValidObjectId(id) ? [{ _id: id }] : []),
          ],
        },
        {
          $set: { status },
          $push: { history: { status, timestamp: new Date(), note: note || `Status updated to ${status}` } },
        },
        { new: true }
      );
      if (!order) {
        return res.status(404).json({ success: false, message: 'Order not found' });
      }
      return res.json({ success: true, data: order });
    }
    // fallback to memory
    const order = memoryOrders.find(
      (o) => o.orderRef === id || o.orderId === id || o.pickupCode === id || (o._id && String(o._id) === id)
    );
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    order.status = status;
    if (!order.history) order.history = [];
    order.history.push({ status, timestamp: new Date(), note: note || `Status updated to ${status}` });
    return res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/** PATCH order lifecycle status (Received → Packing → Ready → Completed) */
router.patch('/:id/status', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, note } = req.body;
    const validStatuses = ['Received', 'Packing', 'Ready for Pickup', 'Ready', 'Completed', 'Cancelled'];
    if (!status || !validStatuses.includes(status)) {
      return res
        .status(400)
        .json({ success: false, message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }
    const historyEntry = { status, timestamp: new Date(), note: note || `Status updated to ${status}` };

    if (getIsConnected()) {
      const order = await Order.findOne({
        $or: [{ orderId: id }, { id }, { _id: id.match(/^[0-9a-fA-F]{24}$/) ? id : null }],
      });
      if (!order) {
        return res.status(404).json({ success: false, message: 'Order not found' });
      }
      order.status = status;
      order.history.push(historyEntry);
      await order.save();
      return res.json({ success: true, data: order });
    }
    // fallback memory
    const order = memoryOrders.find((o) => o.orderId === id || o.id === id);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found' });
    }
    order.status = status;
    order.history.push(historyEntry);
    return res.json({ success: true, data: order });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/** POST verify 4‑digit pickup PIN */
router.post('/verify-pin', async (req, res) => {
  try {
    const { orderId, pickupCode, pin, confirmationPin } = req.body;
    const incomingPin = confirmationPin || pin;
    if (!incomingPin || String(incomingPin).trim().length !== 4) {
      return res.status(400).json({ success: false, message: 'A 4-digit pickup PIN is required' });
    }
    const cleanPin = String(incomingPin).trim();

    if (getIsConnected()) {
      const query = [];
      if (orderId) {
        query.push({ orderId });
        if (/^[0-9a-fA-F]{24}$/.test(orderId)) query.push({ _id: orderId });
      }
      if (pickupCode) query.push({ pickupCode });

      const order = query.length
        ? await Order.findOne({ $or: query })
        : await Order.findOne({ $or: [{ pin: cleanPin }, { confirmationPin: cleanPin }] });
      if (!order) {
        return res.status(404).json({ success: false, message: 'Order reference not found' });
      }
      const matchPin = order.confirmationPin || order.pin;
      if (matchPin !== cleanPin && order.pin !== cleanPin) {
        return res.status(401).json({ success: false, message: 'Invalid 4-digit pickup PIN' });
      }
      return res.json({
        success: true,
        verified: true,
        message: '4-digit PIN verified successfully. Handover authorized.',
        data: order,
      });
    }
    // fallback memory
    const order = (orderId || pickupCode)
      ? memoryOrders.find((o) => o.orderId === orderId || o.pickupCode === pickupCode || o._id === orderId)
      : memoryOrders.find((o) => (o.confirmationPin || o.pin) === cleanPin);
    if (!order) {
      return res.status(404).json({ success: false, message: 'Order reference not found' });
    }
    const matchPin = order.confirmationPin || order.pin;
    if (matchPin !== cleanPin && order.pin !== cleanPin) {
      return res.status(401).json({ success: false, message: 'Invalid 4-digit pickup PIN' });
    }
    return res.json({
      success: true,
      verified: true,
      message: '4-digit PIN verified successfully. Handover authorized.',
      data: order,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
