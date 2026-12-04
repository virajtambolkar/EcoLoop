import { useEffect, useState } from 'react';
import { CheckCircle2, Package, ShoppingBag, Truck } from 'lucide-react';
import {
  formatTimestamp,
  getAllDonations,
  getAllOrders,
  getMarketplaceItems,
  updateOrderStatus,
} from '../../firebase/firestoreHelpers';
import StatusBadge from '../../components/common/StatusBadge';
import { GlassNavGroup, GlassNavItem } from '../../components/motion/GlassNavGroup';
import { useIsland } from '../../components/motion/IslandContext';

export default function AllTransactions() {
  const { notify } = useIsland();
  const [tab, setTab] = useState('donations');
  const [donations, setDonations] = useState([]);
  const [items, setItems] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [d, m, o] = await Promise.all([
          getAllDonations(),
          getMarketplaceItems(),
          getAllOrders(),
        ]);
        if (!active) return;
        setDonations(d);
        setItems(m);
        setOrders(o);
      } catch (err) {
        console.error('[AllTransactions] Load error:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleMarkDelivered = async (orderId) => {
    await updateOrderStatus(orderId, 'delivered');
    setOrders((prev) =>
      prev.map((o) => (o.orderId === orderId ? { ...o, status: 'delivered' } : o))
    );
    notify({
      title: 'Order delivered',
      subtitle: `Order ${orderId} marked as delivered.`,
      type: 'success',
    });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-eco-emerald">
            Platform Audit Log
          </span>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">
            All Portal Transactions
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            End-to-end visibility across donations, refurbished inventory, and
            customer orders.
          </p>
        </div>

        <GlassNavGroup
          hoverLayoutId="transactions-hover"
          activeLayoutId="transactions-active"
          variant="light"
          className="flex flex-wrap gap-2"
        >
          <GlassNavItem id="donations" isActive={tab === 'donations'}>
            <button
              type="button"
              onClick={() => setTab('donations')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold transition-colors ${
                tab === 'donations'
                  ? 'text-white'
                  : 'rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              <span>Donations ({donations.length})</span>
            </button>
          </GlassNavItem>
          <GlassNavItem id="marketplace" isActive={tab === 'marketplace'}>
            <button
              type="button"
              onClick={() => setTab('marketplace')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold transition-colors ${
                tab === 'marketplace'
                  ? 'text-white'
                  : 'rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span>Marketplace ({items.length})</span>
            </button>
          </GlassNavItem>
          <GlassNavItem id="orders" isActive={tab === 'orders'}>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold transition-colors ${
                tab === 'orders'
                  ? 'text-white'
                  : 'rounded-xl border border-slate-200/80 bg-white/70 text-slate-600 hover:text-slate-900'
              }`}
            >
              <Truck className="h-3.5 w-3.5" />
              <span>Orders ({orders.length})</span>
            </button>
          </GlassNavItem>
        </GlassNavGroup>
      </div>

      {loading ? (
        <p className="mt-8 text-sm text-slate-500">Loading platform records...</p>
      ) : tab === 'donations' ? (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-bold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Device</th>
                <th className="px-4 py-3">Donor</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Assigned NGO</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {donations.map((d) => (
                <tr key={d.donationId} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {d.deviceName}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{d.donorName}</td>
                  <td className="px-4 py-3 text-slate-600">{d.category}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {d.assignedNgoName || 'Unassigned'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={d.status} />
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {formatTimestamp(d.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : tab === 'marketplace' ? (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-bold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Item Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">NGO</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Repair Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item) => (
                <tr key={item.itemId} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {item.title}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{item.category}</td>
                  <td className="px-4 py-3 text-slate-600">{item.ngoName}</td>
                  <td className="px-4 py-3 font-bold text-eco-emerald">
                    ₹{Number(item.price || 0).toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={item.isSold ? 'sold' : 'available'} />
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 text-slate-600">
                    {item.repairSummary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-bold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Delivery Address</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((order) => (
                <tr key={order.orderId} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-mono text-slate-500">
                    {order.orderId}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {order.itemTitle}
                  </td>
                  <td className="px-4 py-3 font-bold text-eco-emerald">
                    ₹{Number(order.amount || 0).toLocaleString('en-IN')}
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 text-slate-600">
                    {order.deliveryAddress}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={order.status} />
                  </td>
                  <td className="px-4 py-3">
                    {order.status !== 'delivered' ? (
                      <button
                        onClick={() => handleMarkDelivered(order.orderId)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-eco-emerald hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Mark Delivered
                      </button>
                    ) : (
                      <span className="text-slate-400">Completed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
