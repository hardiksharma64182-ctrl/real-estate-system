import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { dataService } from '../services/dataService';
import { authService } from '../services/authService';

const AppContext = createContext();

export const AppProvider = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();

  // Navigation / View State
  const [activeTab, _setActiveTab] = useState('home'); // 'home', 'properties', 'owners', 'customers', 'bookings', 'admin'
  const [adminSection, setAdminSection] = useState('overview'); // 'overview', 'properties', 'owners', 'customers', 'bookings', 'payments', 'settings'

  // Keep activeTab synchronized with current URL path
  useEffect(() => {
    const path = location.pathname;
    if (path === '/') _setActiveTab('home');
    else if (path.startsWith('/properties')) _setActiveTab('properties');
    else if (path.startsWith('/owners')) _setActiveTab('owners');
    else if (path.startsWith('/customers')) _setActiveTab('customers');
    else if (path.startsWith('/bookings')) _setActiveTab('bookings');
    else if (path.startsWith('/admin')) _setActiveTab('admin');
  }, [location.pathname]);

  const setActiveTab = (tab) => {
    _setActiveTab(tab);
    if (tab === 'home') navigate('/');
    else if (tab === 'properties') navigate('/properties');
    else if (tab === 'owners') navigate('/owners');
    else if (tab === 'customers') navigate('/customers');
    else if (tab === 'bookings') navigate('/bookings');
    else if (tab === 'admin') navigate('/admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goToTab = setActiveTab;

  // Theme State: 'emerald', 'sapphire', 'burgundy', 'bronze', 'navy'
  const [currentTheme, setCurrentTheme] = useState(() => {
    return localStorage.getItem('lux_theme') || 'emerald';
  });

  const changeTheme = (themeId) => {
    setCurrentTheme(themeId);
    try {
      localStorage.setItem('lux_theme', themeId);
      document.documentElement.setAttribute('data-theme', themeId);
    } catch (e) {
      console.warn(e);
    }
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme);
  }, [currentTheme]);

  // Auth State (verified strictly via Supabase session; never trust localStorage as proof)
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  // On mount: re-verify the Supabase session and refresh profile role from DB.
  // This fixes the case where a stale localStorage role differs from the DB role.
  useEffect(() => {
    let cancelled = false;
    authService.refreshSessionFromSupabase().then((refreshedUser) => {
      if (!cancelled) {
        setCurrentUser(refreshedUser);
        setIsAuthLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Data Collections
  const [properties, setProperties] = useState([]);
  const [owners, setOwners] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [buyerProfiles, setBuyerProfiles] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [purchaseRequests, setPurchaseRequests] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [payments, setPayments] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [platformStats, setPlatformStats] = useState({
    totalProperties: 0,
    registeredOwners: 0,
    registeredBuyers: null,
    buyerCountAvailable: false,
    loading: true,
    error: null,
  });
  const [isLoading, setIsLoading] = useState(true);

  // Modal / Interaction State
  const [selectedProperty, setSelectedProperty] = useState(null); // For Details Modal
  const [bookingProperty, setBookingProperty] = useState(null); // For Booking Tour Modal
  const [purchaseProperty, setPurchaseProperty] = useState(null); // For Buy Now Modal
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [supabaseModalOpen, setSupabaseModalOpen] = useState(false);
  const [myBookingsModalOpen, setMyBookingsModalOpen] = useState(false);

  // Global Search Filter from Hero
  const [searchFilters, setSearchFilters] = useState({
    location: '',
    type: '',
    budget: '',
    keyword: '',
  });

  // Toasts
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((toast) => {
    const id = Date.now().toString();
    const newToast = { id, ...toast };
    setToasts((prev) => [...prev, newToast]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Fetch collections strictly according to authenticated role (Admin, Owner, Buyer)
  const refreshData = useCallback(async () => {
    if (isAuthLoading) return;
    setIsLoading(true);
    setPlatformStats((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const role = currentUser?.role || null;
      const isAdmin = role === 'admin';
      const isAuthenticated = Boolean(currentUser?.id);

      const canReadPayments = isAdmin || role === 'customer';
      const [
        propsData,
        ownersData,
        custsData,
        buyerProfilesData,
        booksData,
        publicStatsData,
        purchaseReqsData,
        purchasesData,
        paymentsData,
        notificationsData,
      ] = await Promise.all([
        dataService.getProperties(),
        isAdmin ? dataService.getOwners() : dataService.getPublicOwners(),
        isAdmin ? dataService.getCustomers() : Promise.resolve([]),
        isAdmin ? dataService.getBuyerProfiles() : Promise.resolve([]),
        isAuthenticated ? dataService.getBookings() : Promise.resolve([]),
        dataService.getPublicPlatformStats().catch(() => null),
        isAuthenticated ? dataService.getPurchaseRequests().catch(() => []) : Promise.resolve([]),
        isAuthenticated ? dataService.getPurchases().catch(() => []) : Promise.resolve([]),
        canReadPayments ? dataService.getPayments().catch(() => []) : Promise.resolve([]),
        isAuthenticated ? dataService.getNotifications().catch(() => []) : Promise.resolve([]),
      ]);

      const safeProps = propsData || [];
      const safeOwners = ownersData || [];
      const safeBuyerProfiles = buyerProfilesData || [];

      setProperties(safeProps);
      setOwners(safeOwners);
      setCustomers(custsData || []);
      setBuyerProfiles(safeBuyerProfiles);
      setBookings(booksData || []);
      setPurchaseRequests(purchaseReqsData || []);
      setPurchases(purchasesData || []);
      setPayments(paymentsData || []);
      setNotifications(notificationsData || []);

      const resolvedBuyersCount = isAdmin
        ? safeBuyerProfiles.length
        : typeof publicStatsData?.registered_buyers === 'number'
        ? publicStatsData.registered_buyers
        : null;

      setPlatformStats({
        totalProperties:
          typeof publicStatsData?.total_properties === 'number'
            ? publicStatsData.total_properties
            : safeProps.length,
        registeredOwners:
          typeof publicStatsData?.registered_owners === 'number'
            ? publicStatsData.registered_owners
            : safeOwners.length,
        registeredBuyers: resolvedBuyersCount,
        buyerCountAvailable: resolvedBuyersCount !== null,
        loading: false,
        error: null,
      });
    } catch (err) {
      console.error('Error loading real estate data:', err);
      setPlatformStats((prev) => ({
        ...prev,
        loading: false,
        error: err?.message || 'Could not load statistics.',
      }));
      addToast({
        type: 'error',
        title: 'Error Loading Data',
        message: err?.message || 'Could not sync real estate listings.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [addToast, currentUser, isAuthLoading]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Save current user
  useEffect(() => {
    try {
      if (currentUser) {
        localStorage.setItem('lux_current_user', JSON.stringify(currentUser));
      } else {
        localStorage.removeItem('lux_current_user');
      }
    } catch (err) {
      console.error(err);
    }
  }, [currentUser]);

  // Authentication through Supabase only
  const login = async (email, password, role = 'customer') => {
    try {
      const authenticatedUser = await authService.signIn(email, password, role);

      setCurrentUser(authenticatedUser);
      setAuthModalOpen(false);

      addToast({
        type: 'success',
        title: 'Welcome Back',
        message: 'Signed in successfully.',
      });

      return authenticatedUser;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Login Failed',
        message: err.message || 'Please verify your credentials.',
      });
      throw err;
    }
  };

  const register = async (userData) => {
    try {
      const registeredUser = await authService.registerCustomer(userData);

      if (registeredUser.requiresEmailConfirmation) {
        setAuthModalOpen(false);
        addToast({
          type: 'success',
          title: 'Verify Your Email',
          message: 'Your account was created. Please verify your email before signing in.',
        });
        return registeredUser;
      }

      setCurrentUser(registeredUser);
      setAuthModalOpen(false);

      addToast({
        type: 'success',
        title: 'Account Created',
        message: `Welcome to LuxeEstate, ${registeredUser.name}!`,
      });

      return registeredUser;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Registration Failed',
        message: err.message || 'Could not create your account.',
      });
      throw err;
    }
  };
  const logout = async () => {
    await authService.signOut();
    setCurrentUser(null);
    addToast({
      type: 'info',
      title: 'Signed Out',
      message: 'You have been signed out successfully.',
    });
    navigate('/');
  };

  // CRUD Operations with Data Service
  const formatSupabaseErrorMessage = (err, fallback) => {
    if (!err) return fallback;
    const parts = [];
    if (err.code) parts.push(`[${err.code}]`);
    if (err.message) parts.push(err.message);
    if (err.details) parts.push(err.details);
    if (err.hint) parts.push(`Hint: ${err.hint}`);
    return parts.length > 0 ? parts.join(' ') : fallback;
  };

  const addProperty = async (data) => {
    try {
      const created = await dataService.addProperty(data);
      await refreshData();
      addToast({
        type: 'success',
        title: 'Property Listed',
        message: `"${data.name}" added to the portfolio.`,
      });
      return created;
    } catch (err) {
      console.error('addProperty error:', {
        code: err?.code,
        message: err?.message,
        details: err?.details,
        hint: err?.hint,
      });
      addToast({
        type: 'error',
        title: 'Failed to Add Property',
        message: formatSupabaseErrorMessage(err, 'Failed to add property.'),
      });
      throw err;
    }
  };

  const updateProperty = async (id, data) => {
    try {
      const updated = await dataService.updateProperty(id, data);
      await refreshData();
      addToast({
        type: 'success',
        title: 'Property Updated',
        message: 'Property details saved successfully.',
      });
      return updated;
    } catch (err) {
      console.error('updateProperty error:', {
        code: err?.code,
        message: err?.message,
        details: err?.details,
        hint: err?.hint,
      });
      addToast({
        type: 'error',
        title: 'Failed to Update Property',
        message: formatSupabaseErrorMessage(err, 'Failed to update property.'),
      });
      throw err;
    }
  };

  const deleteProperty = async (id) => {
    try {
      await dataService.deleteProperty(id);
      await refreshData();
      addToast({
        type: 'info',
        title: 'Property Removed',
        message: 'Property listing has been deleted.',
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Error', message: 'Failed to delete property.' });
      throw err;
    }
  };

  // Owners CRUD
  const addOwner = async (data) => {
    try {
      const created = await dataService.addOwner(data);
      await refreshData();
      addToast({
        type: 'success',
        title: 'Owner Added',
        message: `${data.name} was successfully registered as a property owner.`,
      });
      return created;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Error Adding Owner',
        message: err?.message || 'Failed to add owner.',
      });
      throw err;
    }
  };

  const updateOwner = async (id, data) => {
    try {
      const updated = await dataService.updateOwner(id, data);
      await refreshData();
      addToast({
        type: 'success',
        title: 'Owner Updated',
        message: 'Owner profile updated.',
      });
      return updated;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Error Updating Owner',
        message: err?.message || 'Failed to update owner.',
      });
      throw err;
    }
  };

  const deleteOwner = async (id) => {
    try {
      await dataService.deleteOwner(id);
      await refreshData();
      addToast({
        type: 'info',
        title: 'Owner Removed',
        message: 'Owner record deleted.',
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Error', message: 'Failed to delete owner.' });
      throw err;
    }
  };

  // Customers CRUD
  const addCustomer = async (data) => {
    try {
      const created = await dataService.addCustomer(data);
      await refreshData();
      addToast({
        type: 'success',
        title: 'Buyer Registered',
        message: `${data.name} added to buyer directory.`,
      });
      return created;
    } catch (err) {
      addToast({ type: 'error', title: 'Error', message: 'Failed to add buyer.' });
      throw err;
    }
  };

  const updateCustomer = async (id, data) => {
    try {
      const updated = await dataService.updateCustomer(id, data);
      await refreshData();
      addToast({
        type: 'success',
        title: 'Buyer Updated',
        message: 'Buyer information updated.',
      });
      return updated;
    } catch (err) {
      addToast({ type: 'error', title: 'Error', message: 'Failed to update buyer.' });
      throw err;
    }
  };

  const deleteCustomer = async (id) => {
    try {
      await dataService.deleteCustomer(id);
      await refreshData();
      addToast({
        type: 'info',
        title: 'Buyer Removed',
        message: 'Buyer record deleted.',
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Error', message: 'Failed to delete buyer.' });
      throw err;
    }
  };

  // Bookings CRUD
  const addBooking = async (data) => {
    try {
      const created = await dataService.addBooking(data);
      await refreshData();
      addToast({
        type: 'success',
        title: 'Tour Request Submitted!',
        message: `Your visit request for ${data.visit_date} has been received.`,
      });
      return created;
    } catch (err) {
      console.error('addBooking error:', {
        code: err?.code,
        message: err?.message,
        details: err?.details,
        hint: err?.hint,
      });
      addToast({
        type: 'error',
        title: 'Booking Request Failed',
        message: formatSupabaseErrorMessage(err, 'Failed to submit booking request.'),
      });
      throw err;
    }
  };

  const updateBookingStatus = async (id, status) => {
    try {
      const updated = await dataService.updateBooking(id, { status });
      await refreshData();
      addToast({
        type: 'success',
        title: 'Booking Updated',
        message: `Booking status changed to "${status}".`,
      });
      return updated;
    } catch (err) {
      addToast({ type: 'error', title: 'Error', message: 'Failed to update booking status.' });
      throw err;
    }
  };

  const deleteBooking = async (id) => {
    try {
      await dataService.deleteBooking(id);
      await refreshData();
      addToast({
        type: 'info',
        title: 'Booking Cancelled',
        message: 'Booking record has been removed.',
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Error', message: 'Failed to cancel booking.' });
      throw err;
    }
  };

  // Purchases & Notifications
  const submitPurchaseRequest = async (payload) => {
    try {
      const created = await dataService.submitPurchaseRequest({
        ...payload,
        user: currentUser,
      });
      await refreshData();
      addToast({
        type: 'success',
        title: 'Purchase Request Submitted',
        message: `Your purchase request for "${payload.property?.name}" is pending review.`,
      });
      return created;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Purchase Request Failed',
        message: formatSupabaseErrorMessage(err, 'Could not submit purchase request.'),
      });
      throw err;
    }
  };

  const reviewPurchaseRequest = async (requestId, status, decisionNotes = '') => {
    try {
      const updated = await dataService.reviewPurchaseRequest(requestId, status, decisionNotes);
      await refreshData();
      addToast({
        type: status === 'Approved' ? 'success' : 'info',
        title: `Request ${status}`,
        message: `Purchase request has been ${status.toLowerCase()}.`,
      });
      return updated;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Review Action Failed',
        message: formatSupabaseErrorMessage(err, 'Could not update purchase request.'),
      });
      throw err;
    }
  };

  const cancelPurchaseRequest = async (requestId) => {
    try {
      const updated = await dataService.cancelPurchaseRequest(requestId);
      await refreshData();
      addToast({
        type: 'info',
        title: 'Request Cancelled',
        message: 'Your pending purchase request has been cancelled.',
      });
      return updated;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Cancellation Failed',
        message: formatSupabaseErrorMessage(err, 'Could not cancel purchase request.'),
      });
      throw err;
    }
  };

  const markNotificationRead = async (id) => {
    try {
      await dataService.markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch (err) {
      console.warn('Could not mark notification read:', err);
    }
  };

  const markAllNotificationsRead = async () => {
    if (!currentUser?.id) return;
    try {
      await dataService.markAllNotificationsRead(currentUser.id);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    } catch (err) {
      console.warn('Could not mark notifications read:', err);
    }
  };

  const refundPayment = async ({ paymentId, reason }) => {
    try {
      const res = await dataService.refundRazorpayPayment({ paymentId, reason });
      await refreshData();
      addToast({
        type: 'success',
        title: 'Refund Initiated',
        message: `Refund ${res?.refundId || ''} recorded (${res?.status || 'Refunded'}).`,
      });
      return res;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Refund Failed',
        message: err?.message || 'Could not process Razorpay refund.',
      });
      throw err;
    }
  };

  const recordVerifiedSettlement = async (payload) => {
    try {
      const res = await dataService.recordVerifiedSettlement(payload);
      await refreshData();
      addToast({
        type: 'success',
        title: 'Settlement Verified',
        message: `Settlement reference ${res?.settlementReference || ''} verified.`,
      });
      return res;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Settlement Verification Failed',
        message: formatSupabaseErrorMessage(err, 'Could not verify settlement evidence.'),
      });
      throw err;
    }
  };

  const finalizePropertySale = async ({ purchaseId, closingNotes = '' }) => {
    try {
      const res = await dataService.finalizePropertySale({ purchaseId, closingNotes });
      await refreshData();
      addToast({
        type: 'success',
        title: 'Sale Finalized',
        message: 'Ownership transfer approved and property marked Sold.',
      });
      return res;
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Finalization Blocked',
        message: formatSupabaseErrorMessage(err, 'Could not finalize property sale.'),
      });
      throw err;
    }
  };

  const unreadNotificationsCount = notifications.filter(
    (n) => !n.is_read && (!currentUser?.id || n.user_id === currentUser.id)
  ).length;

  const resetAllData = async () => {
    addToast({
      type: 'warning',
      title: 'Sample Reset Disabled',
      message: 'Demo data restoration is disabled. Your database records have not been changed.',
    });
  };
  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,
        goToTab,
        adminSection,
        setAdminSection,
        currentTheme,
        changeTheme,
        currentUser,
        setCurrentUser,
        isAuthLoading,
        login,
        register,
        logout,
        properties,
        owners,
        customers,
        buyerProfiles,
        bookings,
        purchaseRequests,
        purchases,
        payments,
        notifications,
        unreadNotificationsCount,
        platformStats,
        isLoading,
        refreshData,
        // Modals
        selectedProperty,
        setSelectedProperty,
        bookingProperty,
        setBookingProperty,
        purchaseProperty,
        setPurchaseProperty,
        authModalOpen,
        setAuthModalOpen,
        supabaseModalOpen,
        setSupabaseModalOpen,
        myBookingsModalOpen,
        setMyBookingsModalOpen,
        // Search filters
        searchFilters,
        setSearchFilters,
        // Toasts
        toasts,
        addToast,
        removeToast,
        // CRUD
        addProperty,
        updateProperty,
        deleteProperty,
        addOwner,
        updateOwner,
        deleteOwner,
        addCustomer,
        updateCustomer,
        deleteCustomer,
        addBooking,
        updateBookingStatus,
        deleteBooking,
        submitPurchaseRequest,
        reviewPurchaseRequest,
        cancelPurchaseRequest,
        markNotificationRead,
        markAllNotificationsRead,
        refundPayment,
        recordVerifiedSettlement,
        finalizePropertySale,
        resetAllData,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};

