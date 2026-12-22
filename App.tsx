import React, { useState, useEffect } from 'react';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import InvoiceForm from './components/InvoiceForm';
import InvoicePreview from './components/InvoicePreview';
import PaymentReceipt from './components/PaymentReceipt';
import CustomerManagement from './components/CustomerManagement';
import FinancialReports from './components/FinancialReports';
import Settings from './components/Settings';
import CompanyExpenses from './components/CompanyExpenses';
import Login from './components/Login';
import AdjustmentsManagement from './components/AdjustmentsManagement';
import QuotationManagement from './components/QuotationManagement';
import QuotationForm from './components/QuotationForm';
import QuotationPreview from './components/QuotationPreview';
import StaffDashboard from './components/StaffDashboard';
import AccountantDashboard from './components/AccountantDashboard';
import UserAnalyticsDashboard from './components/UserAnalyticsDashboard';
import CarrierAwbModal from './components/CarrierAwbModal';
import TrackingManagement from './components/TrackingManagement';
import EnquiriesManagement from './components/EnquiriesManagement';
import { supabase } from './supabase';
import { safeStorage } from './safeStorage';
import { Customer, Vendor, Invoice, CompanyInfo, User, Expense, AdjustmentNote, Quotation, PaymentStatus, MonthlySalesClosing, Enquiry, RepresentativeSignature, EnquiryAutomationConfig, WebsiteFormConfig } from './types';
import { DEFAULT_ENQUIRY_AUTOMATION_CONFIG, sortEnquiriesNewestFirst } from './enquiryService';
import { MonthlySalesClosingModal } from './components/MonthlySalesClosingModal';
import { MonthlySalesClosingBanner } from './components/MonthlySalesClosingBanner';
import { MonthlyClosingDashboard } from './components/MonthlyClosingDashboard';
import Logo from './components/Logo';
import { getStoredMonthlyClosings, saveMonthlyClosingToStorage, checkClosingWindow } from './monthlyClosingService';
import { COMPANY_INFO as DEFAULT_COMPANY_INFO } from './constants';
import {
  Bell, Search,
  UserCircle,
  Menu,
  LogOut,
  Loader2,
  PlusCircle,
  X,
  ArrowLeft,
  Printer,
  Truck,
  FileText,
  Edit,
  Wallet,
  ExternalLink,
  Navigation,
  LayoutDashboard,
  Receipt,
  Phone,
  MapPin
} from 'lucide-react';
import { generateId, generateAwbNumber, getCarrierTrackingUrl, prepareInvoiceForSupabase, hydrateInvoiceFromStorage, sortInvoicesByNewestCreated } from './utils';

const getInvoiceAging = (dateStr: string, isPaid: boolean, paidDateStr?: string) => {
  const invDate = new Date(dateStr);
  const endDate = isPaid && paidDateStr ? new Date(paidDateStr) : new Date();
  invDate.setHours(0, 0, 0, 0);
  endDate.setHours(0, 0, 0, 0);
  const diffTime = endDate.getTime() - invDate.getTime();
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'Future';
  if (diffDays === 0) return 'Today';
  if (isPaid) return `Paid in ${diffDays} ${diffDays === 1 ? 'day' : 'days'}`;
  return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} old`;
};

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState('dashboard');

  // Responsive check: mobile device OR short-screen viewport (compact laptops, low height monitors, mobile landscape)
  const checkIsMobileOrShort = () => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth < 1280 || window.innerHeight <= 800;
  };

  const [isMobileOrShort, setIsMobileOrShort] = useState(checkIsMobileOrShort);

  // In Mobile and short-screen views: ALWAYS MINIMIZED BY DEFAULT to icon button on top bar!
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      if (window.innerWidth < 1280 || window.innerHeight <= 800) {
        return false;
      }
      const saved = localStorage.getItem('carryint_desktop_sidebar_open');
      return saved !== null ? saved === 'true' : true;
    }
    return false;
  });
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [selectedQuotation, setSelectedQuotation] = useState<Quotation | null>(null);
  const [editingQuotation, setEditingQuotation] = useState<Quotation | null>(null);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [representativeSignatures, setRepresentativeSignatures] = useState<RepresentativeSignature[]>([]);
  const [enquiryAutomationConfig, setEnquiryAutomationConfig] = useState<EnquiryAutomationConfig>(
    DEFAULT_ENQUIRY_AUTOMATION_CONFIG
  );
  const [websiteForms, setWebsiteForms] = useState<WebsiteFormConfig[]>([]);
  const [quotationPrefillEnquiry, setQuotationPrefillEnquiry] = useState<Enquiry | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [adjustmentNotes, setAdjustmentNotes] = useState<AdjustmentNote[]>([]);
  const [preSelectedInvoice, setPreSelectedInvoice] = useState<Invoice | null>(null);
  const [preSelectedType, setPreSelectedType] = useState<'CREDIT' | 'DEBIT' | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(() => safeStorage.getUser());
  const [authError, setAuthError] = useState<string>('');
  const [isAppLoading, setIsAppLoading] = useState<boolean>(() => !safeStorage.getUser());
  const [companyInfo, setCompanyInfo] = useState<CompanyInfo>(DEFAULT_COMPANY_INFO as any);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [carrierModalInvoice, setCarrierModalInvoice] = useState<Invoice | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [invoiceFilterStatus, setInvoiceFilterStatus] = useState<'ALL' | 'PAID' | 'UNPAID'>('ALL');
  const [invoiceFilterDate, setInvoiceFilterDate] = useState('');
  const [invoiceFilterMonth, setInvoiceFilterMonth] = useState('');
  const [invoiceFilterCreator, setInvoiceFilterCreator] = useState('ALL');
  const [monthlyClosings, setMonthlyClosings] = useState<MonthlySalesClosing[]>(() => getStoredMonthlyClosings());
  const [isClosingModalOpen, setIsClosingModalOpen] = useState(false);
  const [closingModalTargetMonth, setClosingModalTargetMonth] = useState<string | undefined>(undefined);
  const [closingModalEditMode, setClosingModalEditMode] = useState<boolean>(false);

  // Load initial data from Supabase Cloud with resilient multi-tier offline caching
  const loadData = async (forceCloud = false) => {
    try {
      // 1. Instantly hydrate state from safe local cache so user never sees a blank dashboard
      const cachedUsers = safeStorage.getJSON<User[]>('carryint_users', null);
      if (cachedUsers && cachedUsers.length > 0) setUsers(cachedUsers);

      const cachedComp = safeStorage.getJSON<CompanyInfo>('carryint_company_info', null);
      if (cachedComp) setCompanyInfo(cachedComp);

      const cachedCust = safeStorage.getJSON<Customer[]>('carryint_customers', null);
      if (cachedCust && cachedCust.length > 0) setCustomers(cachedCust);

      const cachedVend = safeStorage.getJSON<Vendor[]>('carryint_vendors', null);
      if (cachedVend && cachedVend.length > 0) setVendors(cachedVend);

      const cachedInv = safeStorage.getJSON<any[]>('carryint_invoices', null);
      if (cachedInv && cachedInv.length > 0) {
        setInvoices(sortInvoicesByNewestCreated(cachedInv.map(hydrateInvoiceFromStorage)));
      }

      const cachedExp = safeStorage.getJSON<Expense[]>('carryint_expenses', null);
      if (cachedExp && cachedExp.length > 0) setExpenses(cachedExp);

      const cachedAdj = safeStorage.getJSON<AdjustmentNote[]>('carryint_adjustment_notes', null);
      if (cachedAdj && cachedAdj.length > 0) setAdjustmentNotes(cachedAdj);

      const cachedQuotes = safeStorage.getJSON<Quotation[]>('carryint_quotations', null);
      if (cachedQuotes && cachedQuotes.length > 0) setQuotations(cachedQuotes);

      const cachedClosings = safeStorage.getJSON<MonthlySalesClosing[]>('carryint_monthly_closings', null);
      if (cachedClosings && cachedClosings.length > 0) setMonthlyClosings(cachedClosings);

      const cachedEnquiries = safeStorage.getJSON<Enquiry[]>('carryint_enquiries', null);
      if (cachedEnquiries && cachedEnquiries.length > 0) {
        setEnquiries(sortEnquiriesNewestFirst(cachedEnquiries));
      }

      const cachedSignatures = safeStorage.getJSON<RepresentativeSignature[]>('carryint_rep_signatures', null);
      if (cachedSignatures && cachedSignatures.length > 0) {
        setRepresentativeSignatures(cachedSignatures);
      }

      const cachedEnquiryCfg = safeStorage.getJSON<EnquiryAutomationConfig>('carryint_enquiry_automation_config', null);
      if (cachedEnquiryCfg) {
        setEnquiryAutomationConfig({ ...DEFAULT_ENQUIRY_AUTOMATION_CONFIG, ...cachedEnquiryCfg });
      }

      const cachedWebsiteForms = safeStorage.getJSON<WebsiteFormConfig[]>('carryint_website_forms', null);
      if (cachedWebsiteForms && cachedWebsiteForms.length > 0) {
        setWebsiteForms(cachedWebsiteForms);
      }

      // 2. Fetch all live data from Supabase Cloud in parallel using Promise.allSettled
      // Guarantees mobile network fluctuations or missing tables never abort data loading
      const [
        usersRes,
        companyRes,
        customersRes,
        vendorsRes,
        invoicesRes,
        expensesRes,
        adjustmentsRes,
        quotationsRes,
        closingsRes,
        enquiriesRes,
        signaturesRes,
        enquiryCfgRes,
        websiteFormsRes
      ] = await Promise.allSettled([
        supabase.from('users').select('*'),
        supabase.from('company_info').select('*'),
        supabase.from('customers').select('*'),
        supabase.from('vendors').select('*'),
        supabase.from('invoices').select('*'),
        supabase.from('expenses').select('*'),
        supabase.from('adjustment_notes').select('*'),
        supabase.from('quotations').select('*'),
        supabase.from('monthly_closings').select('*'),
        supabase.from('enquiries').select('*').order('createdAt', { ascending: false }),
        supabase.from('representative_signatures').select('*'),
        supabase.from('enquiry_automation_settings').select('*').eq('id', 'default').maybeSingle(),
        supabase.from('website_forms').select('*').order('createdAt', { ascending: false })
      ]);

      // Process Users
      const defaultAdmin: User = {
        id: 'admin-1',
        name: 'Super Admin',
        email: 'info@carryint.com',
        password: 'intCC3#0',
        role: 'ADMIN'
      };

      if (usersRes.status === 'fulfilled' && usersRes.value.data && usersRes.value.data.length > 0) {
        const liveUsers = usersRes.value.data as User[];
        setUsers(liveUsers);
        safeStorage.setJSON('carryint_users', liveUsers);

        // Keep active session user profile updated with live DB details
        const currentSession = safeStorage.getUser();
        if (currentSession) {
          const freshUser = liveUsers.find(u => u.id === currentSession.id || u.email?.toLowerCase().trim() === currentSession.email?.toLowerCase().trim());
          if (freshUser) {
            setCurrentUser(freshUser);
            safeStorage.setUser(freshUser);
          }
        }
      } else if (!cachedUsers || cachedUsers.length === 0) {
        setUsers([defaultAdmin]);
        safeStorage.setJSON('carryint_users', [defaultAdmin]);
        try {
          await supabase.from('users').upsert([defaultAdmin]);
        } catch (e) {
          console.error('Error seeding default admin:', e);
        }
      }

      // Process Company Info
      if (companyRes.status === 'fulfilled' && companyRes.value.data && companyRes.value.data.length > 0) {
        const remote = companyRes.value.data[0] as any;
        const localSeal = safeStorage.getItem('carryint_company_seal') || '';
        const remoteSeal = remote.bank?.sealUrl !== undefined 
          ? remote.bank.sealUrl 
          : (remote.sealUrl !== undefined ? remote.sealUrl : null);

        const resolvedSeal = remoteSeal !== null ? remoteSeal : (localSeal || '');

        const resolvedDefaultQuoteSeal = remote.bank?.defaultQuotationSeal !== undefined 
          ? remote.bank.defaultQuotationSeal 
          : (remote.defaultQuotationSeal !== undefined ? remote.defaultQuotationSeal : true);

        const resolvedDefaultInvSeal = remote.bank?.defaultInvoiceSeal !== undefined 
          ? remote.bank.defaultInvoiceSeal 
          : (remote.defaultInvoiceSeal !== undefined ? remote.defaultInvoiceSeal : false);

        const merged: CompanyInfo = {
          ...remote,
          sealUrl: resolvedSeal,
          defaultQuotationSeal: resolvedDefaultQuoteSeal,
          defaultInvoiceSeal: resolvedDefaultInvSeal,
          bank: {
            ...remote.bank,
            sealUrl: resolvedSeal,
            defaultQuotationSeal: resolvedDefaultQuoteSeal,
            defaultInvoiceSeal: resolvedDefaultInvSeal
          }
        };
        setCompanyInfo(merged);
        safeStorage.setJSON('carryint_company_info', merged);
      } else if (!cachedComp) {
        const initial = { ...DEFAULT_COMPANY_INFO, trn: '100456209800003', sealUrl: '' };
        setCompanyInfo(initial as any);
      }

      // Process Customers
      if (customersRes.status === 'fulfilled' && customersRes.value.data) {
        setCustomers(customersRes.value.data);
        safeStorage.setJSON('carryint_customers', customersRes.value.data);
      }

      // Process Vendors
      if (vendorsRes.status === 'fulfilled' && vendorsRes.value.data) {
        setVendors(vendorsRes.value.data);
        safeStorage.setJSON('carryint_vendors', vendorsRes.value.data);
      }

      // Process Invoices
      if (invoicesRes.status === 'fulfilled' && invoicesRes.value.data) {
        const normalized = (invoicesRes.value.data as any[]).map(hydrateInvoiceFromStorage);
        const sorted = sortInvoicesByNewestCreated(normalized);
        setInvoices(sorted);
        safeStorage.setJSON('carryint_invoices', sorted);
      }

      // Process Expenses
      if (expensesRes.status === 'fulfilled' && expensesRes.value.data) {
        setExpenses(expensesRes.value.data);
        safeStorage.setJSON('carryint_expenses', expensesRes.value.data);
      }

      // Process Adjustment Notes
      if (adjustmentsRes.status === 'fulfilled' && adjustmentsRes.value.data) {
        setAdjustmentNotes(adjustmentsRes.value.data);
        safeStorage.setJSON('carryint_adjustment_notes', adjustmentsRes.value.data);
      }

      // Process Quotations
      if (quotationsRes.status === 'fulfilled' && quotationsRes.value.data && quotationsRes.value.data.length > 0) {
        setQuotations(quotationsRes.value.data);
        safeStorage.setJSON('carryint_quotations', quotationsRes.value.data);
      }

      // Process Monthly Sales Closings
      if (closingsRes.status === 'fulfilled' && closingsRes.value.data && closingsRes.value.data.length > 0) {
        const liveClosings = (closingsRes.value.data as any[]).map((c: any) => ({
          ...c,
          includedInvoiceIds: Array.isArray(c.includedInvoiceIds) ? c.includedInvoiceIds : []
        })) as MonthlySalesClosing[];
        liveClosings.sort((a, b) => b.month.localeCompare(a.month));
        setMonthlyClosings(liveClosings);
        safeStorage.setJSON('carryint_monthly_closings', liveClosings);
      }

      // Process Enquiries (Always sorted newest on top)
      if (enquiriesRes.status === 'fulfilled' && enquiriesRes.value.data) {
        const normalizedEnquiries = sortEnquiriesNewestFirst(
          (enquiriesRes.value.data as any[]).map((e: any) => ({
            ...e,
            threadReferences: Array.isArray(e.threadReferences) ? e.threadReferences : [],
            emailLogs: Array.isArray(e.emailLogs) ? e.emailLogs : [],
          })) as Enquiry[]
        );
        setEnquiries(normalizedEnquiries);
        safeStorage.setJSON('carryint_enquiries', normalizedEnquiries);
      }

      // Process Representative Email Signatures
      if (signaturesRes.status === 'fulfilled' && signaturesRes.value.data) {
        const liveSigs = signaturesRes.value.data as RepresentativeSignature[];
        setRepresentativeSignatures(liveSigs);
        safeStorage.setJSON('carryint_rep_signatures', liveSigs);
      }

      // Process Enquiry Automation Settings
      if (enquiryCfgRes.status === 'fulfilled' && enquiryCfgRes.value.data) {
        const mergedCfg = {
          ...DEFAULT_ENQUIRY_AUTOMATION_CONFIG,
          ...(enquiryCfgRes.value.data as Partial<EnquiryAutomationConfig>),
        };
        setEnquiryAutomationConfig(mergedCfg);
        safeStorage.setJSON('carryint_enquiry_automation_config', mergedCfg);
      }

      // Process Named Website Forms
      if (websiteFormsRes.status === 'fulfilled' && websiteFormsRes.value.data) {
        const liveForms = websiteFormsRes.value.data as WebsiteFormConfig[];
        setWebsiteForms(liveForms);
        safeStorage.setJSON('carryint_website_forms', liveForms);
      }
    } catch (error) {
      console.error("Error loading data from Supabase:", error);
    } finally {
      setIsAppLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Real-time Supabase subscription for live Website Enquiries (newest always projects to top)
  useEffect(() => {
    if (!currentUser) return;
    const channel = supabase
      .channel('carryint-enquiries-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'enquiries' },
        (payload: any) => {
          setEnquiries((prev) => {
            let next = prev;
            if (payload.eventType === 'INSERT' && payload.new) {
              const incoming = {
                ...payload.new,
                threadReferences: Array.isArray(payload.new.threadReferences)
                  ? payload.new.threadReferences
                  : [],
                emailLogs: Array.isArray(payload.new.emailLogs) ? payload.new.emailLogs : [],
              } as Enquiry;
              const withoutDup = prev.filter((item) => item.id !== incoming.id);
              next = sortEnquiriesNewestFirst([incoming, ...withoutDup]);
            } else if (payload.eventType === 'UPDATE' && payload.new) {
              const updatedRow = {
                ...payload.new,
                threadReferences: Array.isArray(payload.new.threadReferences)
                  ? payload.new.threadReferences
                  : [],
                emailLogs: Array.isArray(payload.new.emailLogs) ? payload.new.emailLogs : [],
              } as Enquiry;
              next = sortEnquiriesNewestFirst(
                prev.map((item) => (item.id === updatedRow.id ? updatedRow : item))
              );
            } else if (payload.eventType === 'DELETE' && payload.old) {
              next = prev.filter((item) => item.id !== payload.old.id);
            }
            safeStorage.setJSON('carryint_enquiries', next);
            return next;
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser]);

  // Automatic Monthly Sales Closing Popup (Triggered within 3 days of month end or unclosed past month)
  useEffect(() => {
    if (!currentUser) return;
    // Auto-open monthly sales closing popup ONLY in the last 3 days of current month if NOT closed
    // Once closed, immediately stops and will only show in next month's last 3 days.
    const windowStatus = checkClosingWindow(new Date(), monthlyClosings);
    const sessionPopupKey = 'carryint_closing_popup_shown_' + windowStatus.currentMonthStr;
    
    if (windowStatus.isClosingWindowActive) {
      try {
        const alreadyShown = sessionStorage.getItem(sessionPopupKey);
        if (!alreadyShown) {
          sessionStorage.setItem(sessionPopupKey, 'true');
          setIsClosingModalOpen(true);
          setClosingModalTargetMonth(windowStatus.currentMonthStr);
        }
      } catch (e) {
        // ignore
      }
    }
  }, [monthlyClosings, currentUser]);

  // Responsive viewport and orientation tracking for Mobile & Short-Screen views
  useEffect(() => {
    let prevIsMobileOrShort = typeof window !== 'undefined' ? (window.innerWidth < 1280 || window.innerHeight <= 800) : false;

    const handleResize = () => {
      if (typeof window === 'undefined') return;
      const current = window.innerWidth < 1280 || window.innerHeight <= 800;
      setIsMobileOrShort(current);
      // When viewport becomes mobile or short-screen, automatically minimize sidebar
      if (current && !prevIsMobileOrShort) {
        setIsSidebarOpen(false);
      }
      prevIsMobileOrShort = current;
    };

    const handleOrientationChange = () => {
      // Mobile browsers (iOS Safari & Chrome) recalculate viewport dimensions over multiple frames
      handleResize();
      setTimeout(handleResize, 50);
      setTimeout(handleResize, 150);
      setTimeout(() => {
        handleResize();
        // Dispatch window resize event so Recharts and canvas elements recompute widths/heights
        window.dispatchEvent(new Event('resize'));
      }, 300);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleOrientationChange);

    // Also listen to modern screen.orientation if available
    if (typeof window !== 'undefined' && window.screen && window.screen.orientation) {
      window.screen.orientation.addEventListener('change', handleOrientationChange);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleOrientationChange);
      if (typeof window !== 'undefined' && window.screen && window.screen.orientation) {
        window.screen.orientation.removeEventListener('change', handleOrientationChange);
      }
    };
  }, []);

  // Save desktop user preference when toggled on large desktop
  useEffect(() => {
    if (!isMobileOrShort) {
      try {
        localStorage.setItem('carryint_desktop_sidebar_open', String(isSidebarOpen));
      } catch (e) {
        // ignore
      }
    }
  }, [isSidebarOpen, isMobileOrShort]);

  const handleLogin = async (emailInput: string, passInput: string) => {
    setAuthError('');
    const trimmedEmail = emailInput.trim().toLowerCase();
    const trimmedPass = passInput.trim();

    // 1. Check currently loaded state first
    let user = users.find(u => u.email?.toLowerCase().trim() === trimmedEmail && u.password?.trim() === trimmedPass);
    
    // 2. Query live cloud database directly to authenticate newest users immediately
    if (!user) {
      try {
        const { data: dbUsers } = await supabase.from('users').select('*');
        if (dbUsers && dbUsers.length > 0) {
          setUsers(dbUsers);
          safeStorage.setJSON('carryint_users', dbUsers);
          user = dbUsers.find(u => u.email?.toLowerCase().trim() === trimmedEmail && u.password?.trim() === trimmedPass);
        }
      } catch (err) {
        console.error('Cloud login check failed:', err);
      }
    }

    // 3. Fallback check for default admin
    if (!user && trimmedEmail === 'info@carryint.com' && trimmedPass === 'intCC3#0') {
      user = {
        id: 'admin-1',
        name: 'Super Admin',
        email: 'info@carryint.com',
        password: 'intCC3#0',
        role: 'ADMIN'
      };
      const updated = [...users.filter(u => u.id !== 'admin-1'), user];
      setUsers(updated);
      safeStorage.setJSON('carryint_users', updated);
      try {
        await supabase.from('users').upsert([user]);
      } catch (e) {
        console.error('Error syncing admin on login:', e);
      }
    }

    if (user) {
      setCurrentUser(user);
      safeStorage.setUser(user);
      setIsAppLoading(true);
      // Immediately fetch complete CRM database upon login so mobile phones never show zeroes
      await loadData(true);
      setIsAppLoading(false);
      return;
    }

    setAuthError('Invalid credentials. Access Denied.');
  };

  const handleLogout = () => {
    setCurrentUser(null);
    safeStorage.clearUser();
  };

  const handleAddUser = async (user: User) => {
    const cleanUser = {
      id: user.id || generateId(),
      name: user.name,
      email: user.email.toLowerCase().trim(),
      password: user.password,
      role: user.role
    };

    const updated = [...users.filter(u => u.id !== cleanUser.id), cleanUser];
    setUsers(updated);
    safeStorage.setJSON('carryint_users', updated);

    try {
      const { error } = await supabase.from('users').upsert([cleanUser]);
      if (error) {
        console.error("Error syncing user to Supabase:", error);
      }
    } catch (err) {
      console.error("Error creating user:", err);
    }
  };

  const handleDeleteUser = async (id: string) => {
    if (users.length <= 1) {
      alert("Cannot delete the only remaining user.");
      return;
    }
    const updated = users.filter(u => u.id !== id);
    setUsers(updated);
    safeStorage.setJSON('carryint_users', updated);

    try {
      const { error } = await supabase.from('users').delete().eq('id', id);
      if (error) {
        console.error("Error deleting user from Supabase:", error);
      }
    } catch (err) {
      console.error("Error deleting user:", err);
    }
  };

  const handleUpdateUser = async (updatedUser: User) => {
    const cleanUser = {
      id: updatedUser.id,
      name: updatedUser.name,
      email: updatedUser.email.toLowerCase().trim(),
      password: updatedUser.password,
      role: updatedUser.role
    };

    const updated = users.map(u => u.id === cleanUser.id ? cleanUser : u);
    setUsers(updated);
    safeStorage.setJSON('carryint_users', updated);

    try {
      const { error } = await supabase.from('users').upsert([cleanUser]);
      if (error) {
        console.error("Error updating user in Supabase:", error);
      }
    } catch (err) {
      console.error("Error updating user:", err);
    }
  };

  const handleUpdateInvoiceStatus = async (invoiceId: string, status: 'PAID' | 'UNPAID', transactionReference?: string) => {
    const updated = invoices.map(inv => {
      if (inv.id === invoiceId) {
        return {
          ...inv,
          status,
          paymentDate: status === 'PAID' ? (inv.paymentDate || new Date().toISOString().split('T')[0]) : undefined,
          paymentMethod: status === 'PAID' ? (inv.paymentMethod || 'Bank Transfer') : undefined,
          transactionReference: status === 'PAID' ? (transactionReference || inv.transactionReference) : undefined
        };
      }
      return inv;
    });
    setInvoices(updated);
    safeStorage.setJSON('carryint_invoices', updated);
    const target = updated.find(i => i.id === invoiceId);
    if (target) {
      try {
        await supabase.from('invoices').upsert([prepareInvoiceForSupabase(target)]);
      } catch (err) {
        console.error('Error updating invoice status in Supabase:', err);
      }
    }
  };
  const handleUpdateVendorStatus = async (
    invoiceId: string, 
    vendorStatus: PaymentStatus, 
    vendorPaymentDate?: string, 
    vendorTransactionReference?: string,
    vendorPaidAmount?: number
  ) => {
    const updated = invoices.map(inv => {
      if (inv.id === invoiceId) {
        const finalPaid = vendorStatus === 'PAID' 
          ? inv.vendorCost 
          : (vendorStatus === 'PARTIAL' ? (vendorPaidAmount !== undefined ? vendorPaidAmount : (inv.vendorPaidAmount || 0)) : 0);
        return {
          ...inv,
          vendorStatus,
          vendorPaidAmount: finalPaid,
          vendorPaymentDate: vendorStatus !== 'UNPAID' ? (vendorPaymentDate || inv.vendorPaymentDate || new Date().toISOString().split('T')[0]) : undefined,
          vendorTransactionReference: vendorStatus !== 'UNPAID' ? (vendorTransactionReference !== undefined ? vendorTransactionReference : inv.vendorTransactionReference) : undefined
        };
      }
      return inv;
    });
    setInvoices(updated);
    safeStorage.setJSON('carryint_invoices', updated);
    const target = updated.find(i => i.id === invoiceId);
    if (target) {
      try {
        await supabase.from('invoices').upsert([prepareInvoiceForSupabase(target)]);
      } catch (err) {
        console.error('Error updating vendor status in Supabase:', err);
      }
    }
  };

  const handleAddExpense = async (expense: Expense) => {
    const updated = [...expenses, expense];
    setExpenses(updated);
    safeStorage.setJSON('carryint_expenses', updated);
    try {
      await supabase.from('expenses').upsert([expense]);
    } catch (err) {
      console.error('Error adding expense to Supabase:', err);
    }
  };
  const handleUpdateExpense = async (updatedExpense: Expense) => {
    const updated = expenses.map(e => e.id === updatedExpense.id ? updatedExpense : e);
    setExpenses(updated);
    safeStorage.setJSON('carryint_expenses', updated);
    try {
      await supabase.from('expenses').upsert([updatedExpense]);
    } catch (err) {
      console.error('Error updating expense in Supabase:', err);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    const updated = expenses.filter(e => e.id !== id);
    setExpenses(updated);
    safeStorage.setJSON('carryint_expenses', updated);
    try {
      await supabase.from('expenses').delete().eq('id', id);
    } catch (err) {
      console.error('Error deleting expense from Supabase:', err);
    }
  };

  const handleAddAdjustmentNote = async (note: AdjustmentNote) => {
    const updatedNotes = [...adjustmentNotes, note];
    setAdjustmentNotes(updatedNotes);
    safeStorage.setJSON('carryint_adjustment_notes', updatedNotes);
    try {
      await supabase.from('adjustment_notes').upsert([note]);
    } catch (err) {
      console.error('Error adding adjustment note to Supabase:', err);
    }

    const updatedInvoices = invoices.map(inv => {
      if (inv.id === note.originalInvoiceId) {
        return {
          ...inv,
          auditLogs: [
            ...(inv.auditLogs || []),
            {
              action: 'EDIT' as const,
              userId: currentUser?.id || 'system',
              userName: currentUser?.name || 'System User',
              timestamp: new Date().toISOString(),
              details: `Issued ${note.type} ${note.noteNumber} for amount ${note.amount} AED (Reason: ${note.reason})`
            }
          ]
        };
      }
      return inv;
    });
    setInvoices(updatedInvoices);
    safeStorage.setJSON('carryint_invoices', updatedInvoices);
    const invTarget = updatedInvoices.find(i => i.id === note.originalInvoiceId);
    if (invTarget) {
      try {
        await supabase.from('invoices').upsert([prepareInvoiceForSupabase(invTarget)]);
      } catch (err) {
        console.error('Error updating invoice audit in Supabase:', err);
      }
    }
  };

  const handleDeleteAdjustmentNote = async (id: string) => {
    const noteToDelete = adjustmentNotes.find(n => n.id === id);
    if (!noteToDelete) return;

    const updated = adjustmentNotes.filter(n => n.id !== id);
    setAdjustmentNotes(updated);
    safeStorage.setJSON('carryint_adjustment_notes', updated);
    try {
      await supabase.from('adjustment_notes').delete().eq('id', id);
    } catch (err) {
      console.error('Error deleting adjustment note from Supabase:', err);
    }

    const updatedInvoices = invoices.map(inv => {
      if (inv.id === noteToDelete.originalInvoiceId) {
        return {
          ...inv,
          auditLogs: [
            ...(inv.auditLogs || []),
            {
              action: 'EDIT' as const,
              userId: currentUser?.id || 'system',
              userName: currentUser?.name || 'System User',
              timestamp: new Date().toISOString(),
              details: `Deleted ${noteToDelete.type} ${noteToDelete.noteNumber} for amount ${noteToDelete.amount} AED`
            }
          ]
        };
      }
      return inv;
    });
    setInvoices(updatedInvoices);
    safeStorage.setJSON('carryint_invoices', updatedInvoices);
    const invTarget = updatedInvoices.find(i => i.id === noteToDelete.originalInvoiceId);
    if (invTarget) {
      try {
        await supabase.from('invoices').upsert([prepareInvoiceForSupabase(invTarget)]);
      } catch (err) {
        console.error('Error updating invoice audit in Supabase:', err);
      }
    }
  };

  const handleSaveInvoice = async (invoice: Invoice) => {
    const exists = invoices.find(inv => inv.id === invoice.id);
    let updatedInvoices;
    if (exists) {
      updatedInvoices = invoices.map(inv => inv.id === invoice.id ? invoice : inv);
    } else {
      updatedInvoices = [invoice, ...invoices];
    }
    const sorted = sortInvoicesByNewestCreated(updatedInvoices);
    setInvoices(sorted);
    safeStorage.setJSON('carryint_invoices', sorted);
    try {
      await supabase.from('invoices').upsert([prepareInvoiceForSupabase(invoice)]);
    } catch (err) {
      console.error('Error saving invoice to Supabase:', err);
    }
    setSelectedInvoice(invoice);
    setActiveTab('view-invoice');
  };

  const handleQuickUpdateCarrier = async (updatedInvoice: Invoice) => {
    const updated = invoices.map(inv => inv.id === updatedInvoice.id ? updatedInvoice : inv);
    const sorted = sortInvoicesByNewestCreated(updated);
    setInvoices(sorted);
    safeStorage.setJSON('carryint_invoices', sorted);
    try {
      await supabase.from('invoices').upsert([prepareInvoiceForSupabase(updatedInvoice)]);
    } catch (err) {
      console.error('Error updating carrier AWB in Supabase:', err);
    }
    if (selectedInvoice && selectedInvoice.id === updatedInvoice.id) {
      setSelectedInvoice(updatedInvoice);
    }
  };

  const handleDeleteInvoice = async (id: string) => {
    if (currentUser?.role === 'STAFF') {
      alert('Access Denied: Standard Staff cannot delete tax invoices. Please contact your Manager or System Administrator.');
      return;
    }
    if (confirm('Are you sure you want to delete this invoice? This action cannot be undone.')) {
      const updated = invoices.filter(inv => inv.id !== id);
      setInvoices(updated);
      safeStorage.setJSON('carryint_invoices', updated);
      try {
        await supabase.from('invoices').delete().eq('id', id);
      } catch (err) {
        console.error('Error deleting invoice from Supabase:', err);
      }
    }
  };

  const handleEditInvoice = (inv: Invoice) => {
    setSelectedInvoice(inv);
    setActiveTab('create-invoice');
  };

  const handleAddCustomer = async (customer: Customer) => {
    const updated = [...customers, customer];
    setCustomers(updated);
    safeStorage.setJSON('carryint_customers', updated);
    try {
      await supabase.from('customers').upsert([customer]);
    } catch (err) {
      console.error('Error saving customer to Supabase:', err);
    }
  };

  const handleEditCustomer = async (updatedCustomer: Customer) => {
    const updated = customers.map(c => c.id === updatedCustomer.id ? updatedCustomer : c);
    setCustomers(updated);
    safeStorage.setJSON('carryint_customers', updated);
    try {
      await supabase.from('customers').upsert([updatedCustomer]);
    } catch (err) {
      console.error('Error updating customer in Supabase:', err);
    }
  };

  const handleDeleteCustomer = async (id: string) => {
    if (confirm('Are you sure you want to remove this client? This will affect existing invoices linked to this client.')) {
      const updated = customers.filter(c => c.id !== id);
      setCustomers(updated);
      safeStorage.setJSON('carryint_customers', updated);
      try {
        await supabase.from('customers').delete().eq('id', id);
      } catch (err) {
        console.error('Error deleting customer from Supabase:', err);
      }
    }
  };

  const handleUpdateCompanyInfo = async (info: CompanyInfo) => {
    const cleanSeal = info.sealUrl || '';
    const updatedInfo: CompanyInfo = {
      ...info,
      sealUrl: cleanSeal,
      bank: {
        ...info.bank,
        sealUrl: cleanSeal,
        defaultQuotationSeal: info.defaultQuotationSeal ?? false,
        defaultInvoiceSeal: info.defaultInvoiceSeal ?? false
      }
    };

    setCompanyInfo(updatedInfo);
    safeStorage.setJSON('carryint_company_info', updatedInfo);
    if (cleanSeal) {
      safeStorage.setItem('carryint_company_seal', cleanSeal);
    } else {
      safeStorage.removeItem('carryint_company_seal');
    }

    try {
      const payload: any = {
        id: '1',
        name: updatedInfo.name || '',
        address: updatedInfo.address || '',
        contact: updatedInfo.contact || '',
        email: updatedInfo.email || '',
        website: updatedInfo.website || '',
        trn: updatedInfo.trn || '',
        logoUrl: updatedInfo.logoUrl || '',
        bank: {
          ...updatedInfo.bank,
          sealUrl: cleanSeal,
          defaultQuotationSeal: updatedInfo.defaultQuotationSeal ?? false,
          defaultInvoiceSeal: updatedInfo.defaultInvoiceSeal ?? false
        }
      };
      const { error } = await supabase.from('company_info').upsert([payload]);
      if (error) {
        console.error('Error updating company info in Supabase:', error);
      }
    } catch (err) {
      console.error('Error updating company info in Supabase:', err);
    }
  };

  const [selectedVendor, setSelectedVendor] = useState<Vendor | null>(null);
  const [vendorInvoiceFilter, setVendorInvoiceFilter] = useState<'ALL' | 'UNPAID' | 'PAID_LATEST'>('ALL');
  const [showVendorDescriptions, setShowVendorDescriptions] = useState(false);
  const [includeVendorCreditNotes, setIncludeVendorCreditNotes] = useState(false);
  const [includeVendorDebitNotes, setIncludeVendorDebitNotes] = useState(false);
  const [selectedVendorNoteIds, setSelectedVendorNoteIds] = useState<string[]>([]);
  const [isAddingVendor, setIsAddingVendor] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [newVendor, setNewVendor] = useState<Partial<Vendor>>({});
  const [selectedVendorInvoiceIds, setSelectedVendorInvoiceIds] = useState<string[]>([]);

  const openVendorStatement = (v: Vendor) => {
    setSelectedVendor(v);
    setSelectedVendorInvoiceIds([]);
    setIncludeVendorCreditNotes(false);
    setIncludeVendorDebitNotes(false);
    setSelectedVendorNoteIds([]);
  };
  const [vendorPaymentModalInvoice, setVendorPaymentModalInvoice] = useState<Invoice | null>(null);
  const [modalVendorStatus, setModalVendorStatus] = useState<PaymentStatus>('PAID');
  const [modalVendorPaidAmount, setModalVendorPaidAmount] = useState<number>(0);
  const [modalVendorPaymentDate, setModalVendorPaymentDate] = useState<string>('');
  const [modalVendorPaymentRef, setModalVendorPaymentRef] = useState<string>('');

  const openVendorPaymentModal = (inv: Invoice) => {
    setVendorPaymentModalInvoice(inv);
    const currStatus = inv.vendorStatus || 'UNPAID';
    setModalVendorStatus(currStatus);
    setModalVendorPaidAmount(currStatus === 'PAID' ? inv.vendorCost : (inv.vendorPaidAmount || 0));
    setModalVendorPaymentDate(inv.vendorPaymentDate || new Date().toISOString().split('T')[0]);
    setModalVendorPaymentRef(inv.vendorTransactionReference || '');
  };

  // Automatically update document title based on the active preview (Invoice, Receipt, Quotation, Vendor Statement)
  // Ensures mobile and desktop browsers save PDFs with the exact reference number as file name
  useEffect(() => {
    const defaultTitle = 'Carryint CRM & Invoicing';
    if (activeTab === 'view-invoice' && selectedInvoice) {
      document.title = selectedInvoice.invoiceNumber;
    } else if (activeTab === 'view-receipt' && selectedInvoice) {
      const receiptNo = `RCP-${selectedInvoice.invoiceNumber.split('-')[1] || selectedInvoice.invoiceNumber}`;
      document.title = receiptNo;
    } else if (activeTab === 'view-quotation' && selectedQuotation) {
      document.title = selectedQuotation.quotationNumber;
    } else if (activeTab === 'vendors' && selectedVendor) {
      document.title = `Vendor_Statement_${selectedVendor.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_${new Date().toISOString().split('T')[0]}`;
    } else {
      document.title = defaultTitle;
    }
  }, [activeTab, selectedInvoice, selectedQuotation, selectedVendor]);

  const handleAddVendorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newVendor.name && newVendor.contact && newVendor.address) {
      if (editingVendor) {
        const updatedVendorObj: Vendor = { ...editingVendor, ...newVendor } as Vendor;
        const updatedVendors = vendors.map(v => v.id === editingVendor.id ? updatedVendorObj : v);
        setVendors(updatedVendors);
        safeStorage.setJSON('carryint_vendors', updatedVendors);
        setEditingVendor(null);
        try {
          await supabase.from('vendors').upsert([updatedVendorObj]);
        } catch (err) {
          console.error('Error updating vendor in Supabase:', err);
        }
      } else {
        const vendorToAdd: Vendor = {
          ...(newVendor as Vendor),
          id: generateId(),
        };
        const updated = [...vendors, vendorToAdd];
        setVendors(updated);
        safeStorage.setJSON('carryint_vendors', updated);
        try {
          await supabase.from('vendors').upsert([vendorToAdd]);
        } catch (err) {
          console.error('Error adding vendor to Supabase:', err);
        }
      }
      setIsAddingVendor(false);
      setNewVendor({});
    }
  };

  const handleDeleteVendor = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm('Are you sure you want to remove this vendor?')) {
      const updated = vendors.filter(v => v.id !== id);
      setVendors(updated);
      safeStorage.setJSON('carryint_vendors', updated);
      try {
        await supabase.from('vendors').delete().eq('id', id);
      } catch (err) {
        console.error('Error deleting vendor from Supabase:', err);
      }
    }
  };

  const handleEditVendor = (v: Vendor, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingVendor(v);
    setNewVendor(v);
    setIsAddingVendor(true);
  };

  const handleSaveQuotation = async (quotation: Quotation, andPreview = false) => {
    const exists = quotations.find(q => q.id === quotation.id);
    let updated: Quotation[];
    if (exists) {
      updated = quotations.map(q => q.id === quotation.id ? quotation : q);
    } else {
      updated = [quotation, ...quotations];
    }
    setQuotations(updated);
    safeStorage.setJSON('carryint_quotations', updated);
    try {
      const { error } = await supabase.from('quotations').upsert([quotation]);
      if (error) {
        console.warn('Quotations Supabase sync notice:', error.message);
      }
    } catch (e) {
      console.warn('Quotations Supabase sync skipped:', e);
    }

    if (andPreview) {
      setSelectedQuotation(quotation);
      setActiveTab('view-quotation');
    } else {
      setActiveTab('quotations');
    }

    // If this quotation was created from a Website Enquiry, link it automatically
    if (quotationPrefillEnquiry) {
      const linkedEnquiry: Enquiry = {
        ...quotationPrefillEnquiry,
        linkedQuotationId: quotation.id,
        linkedQuotationNumber: quotation.quotationNumber,
        status: quotationPrefillEnquiry.status === 'NEW' ? 'IN_PROGRESS' : quotationPrefillEnquiry.status,
        updatedAt: new Date().toISOString(),
      };
      handleUpdateEnquiry(linkedEnquiry);
      setQuotationPrefillEnquiry(null);
    }
  };

  const handleAddEnquiry = async (enquiry: Enquiry) => {
    const updated = sortEnquiriesNewestFirst([enquiry, ...enquiries.filter((e) => e.id !== enquiry.id)]);
    setEnquiries(updated);
    safeStorage.setJSON('carryint_enquiries', updated);
    try {
      const { error } = await supabase.from('enquiries').upsert([enquiry]);
      if (error) console.warn('Enquiries Supabase sync notice:', error.message);
    } catch (e) {
      console.warn('Enquiries Supabase sync skipped:', e);
    }
  };

  const handleUpdateEnquiry = async (enquiry: Enquiry) => {
    const updated = sortEnquiriesNewestFirst(
      enquiries.map((e) => (e.id === enquiry.id ? enquiry : e))
    );
    setEnquiries(updated);
    safeStorage.setJSON('carryint_enquiries', updated);
    try {
      const { error } = await supabase.from('enquiries').upsert([enquiry]);
      if (error) console.warn('Enquiries Supabase update notice:', error.message);
    } catch (e) {
      console.warn('Enquiries Supabase update skipped:', e);
    }
  };

  const handleDeleteEnquiry = async (id: string) => {
    const updated = enquiries.filter((e) => e.id !== id);
    setEnquiries(updated);
    safeStorage.setJSON('carryint_enquiries', updated);
    try {
      const { error } = await supabase.from('enquiries').delete().eq('id', id);
      if (error) console.warn('Enquiries Supabase delete notice:', error.message);
    } catch (e) {
      console.warn('Enquiries Supabase delete skipped:', e);
    }
  };

  const handleSaveSignature = async (sig: RepresentativeSignature) => {
    const exists = representativeSignatures.some((s) => s.userId === sig.userId);
    const updated = exists
      ? representativeSignatures.map((s) => (s.userId === sig.userId ? sig : s))
      : [...representativeSignatures, sig];
    setRepresentativeSignatures(updated);
    safeStorage.setJSON('carryint_rep_signatures', updated);
    try {
      const { error } = await supabase.from('representative_signatures').upsert([sig]);
      if (error) console.warn('Signatures Supabase sync notice:', error.message);
    } catch (e) {
      console.warn('Signatures Supabase sync skipped:', e);
    }
  };

  const handleSaveAutomationConfig = async (cfg: EnquiryAutomationConfig) => {
    setEnquiryAutomationConfig(cfg);
    safeStorage.setJSON('carryint_enquiry_automation_config', cfg);
    try {
      const { error } = await supabase.from('enquiry_automation_settings').upsert([cfg]);
      if (error) console.warn('Automation config Supabase sync notice:', error.message);
    } catch (e) {
      console.warn('Automation config Supabase sync skipped:', e);
    }
  };

  const handleSaveWebsiteForm = async (formCfg: WebsiteFormConfig) => {
    const updated = [formCfg, ...websiteForms.filter((f) => f.id !== formCfg.id)];
    setWebsiteForms(updated);
    safeStorage.setJSON('carryint_website_forms', updated);
    try {
      const { error } = await supabase.from('website_forms').upsert([formCfg]);
      if (error) console.warn('Website form Supabase sync notice:', error.message);
    } catch (e) {
      console.warn('Website form Supabase sync skipped:', e);
    }
  };

  const handleDeleteWebsiteForm = async (id: string) => {
    const updated = websiteForms.filter((f) => f.id !== id);
    setWebsiteForms(updated);
    safeStorage.setJSON('carryint_website_forms', updated);
    try {
      const { error } = await supabase.from('website_forms').delete().eq('id', id);
      if (error) console.warn('Website form Supabase delete notice:', error.message);
    } catch (e) {
      console.warn('Website form Supabase delete skipped:', e);
    }
  };

  const handleCreateQuotationFromEnquiry = (enquiry: Enquiry) => {
    setEditingQuotation(null);
    setQuotationPrefillEnquiry(enquiry);
    setActiveTab('create-quotation');
  };

  const handleDeleteQuotation = async (id: string) => {
    if (confirm('Are you sure you want to delete this quotation?')) {
      const updated = quotations.filter(q => q.id !== id);
      setQuotations(updated);
      safeStorage.setJSON('carryint_quotations', updated);
      try {
        const { error } = await supabase.from('quotations').delete().eq('id', id);
        if (error) {
          console.warn('Quotations Supabase delete notice:', error.message);
        }
      } catch (e) {
        console.warn('Quotations Supabase delete skipped:', e);
      }
    }
  };

  const handleDuplicateQuotation = (quotation: Quotation) => {
    const today = new Date().toISOString().split('T')[0];
    const valD = new Date(today);
    valD.setDate(valD.getDate() + 5);

    const duplicated: Quotation = {
      ...quotation,
      id: generateId(),
      quotationNumber: `${quotation.quotationNumber}-COPY`,
      date: today,
      validityDate: valD.toISOString().split('T')[0],
      includeSeal: quotation.includeSeal !== undefined ? quotation.includeSeal : true,
      status: 'DRAFT',
      createdAt: new Date().toISOString()
    };
    setEditingQuotation(duplicated);
    setActiveTab('create-quotation');
  };

  const handleConvertToInvoice = (quotation: Quotation) => {
    if (confirm(`Convert quotation "${quotation.quotationNumber}" for ${quotation.customerName} into an active invoice?`)) {
      const currentYear = new Date().getFullYear();
      const yearPrefix = `INV-${currentYear}-`;
      const numbers = invoices
        .map(i => i.invoiceNumber)
        .filter(num => num && num.startsWith(yearPrefix))
        .map(num => {
          const parts = num.split('-');
          return parseInt(parts[2], 10);
        })
        .filter(n => !isNaN(n));
      const nextNum = numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
      const invNumber = `${yearPrefix}${String(nextNum).padStart(4, '0')}`;

      const matchedCust = customers.find(c => 
        c.id === quotation.customerId || 
        c.name.trim().toLowerCase() === quotation.customerName.trim().toLowerCase()
      );

      const draftInvoice: Invoice = {
        id: generateId(),
        invoiceNumber: invNumber,
        date: new Date().toISOString().split('T')[0],
        customerId: matchedCust ? matchedCust.id : (quotation.customerId || generateId()),
        customerName: quotation.customerName,
        customerAddress: quotation.customerAddress,
        customerContact: quotation.customerContact,
        customerEmail: quotation.customerEmail,
        customerVat: quotation.customerVat,
        destinationCountry: quotation.destinationCountry || 'United Arab Emirates',
        items: quotation.items.map(item => ({
          commodityType: item.commodityType,
          description: item.description,
          weight: item.weight,
          cbm: item.cbm,
          quantity: item.quantity,
          coo: quotation.originCountry || 'United Arab Emirates',
          price: item.price,
          vatPercent: item.vatPercent || 0
        })),
        vendorCost: 0,
        agentCommission: 0,
        pickupCost: 0,
        status: 'UNPAID',
        vendorStatus: 'UNPAID',
        totalAmount: quotation.totalAmount,
        totalVat: quotation.vatAmount,
        netAmount: quotation.subtotal,
        profit: quotation.subtotal,
        createdBy: currentUser?.id || 'admin-1',
        createdByName: currentUser?.name || 'Super Admin',
        auditLogs: [
          {
            action: 'CREATE',
            userId: currentUser?.id || 'system',
            userName: currentUser?.name || 'System User',
            timestamp: new Date().toISOString(),
            details: `Converted from Quotation ${quotation.quotationNumber}`
          }
        ]
      };

      if (!matchedCust && quotation.customerName.trim()) {
        const newCust: Customer = {
          id: draftInvoice.customerId,
          name: quotation.customerName.trim(),
          address: quotation.customerAddress.trim() || 'Dubai, UAE',
          contact: quotation.customerContact.trim() || '+971',
          email: quotation.customerEmail?.trim(),
          vatNumber: quotation.customerVat?.trim(),
          type: quotation.customerCategory === 'COMMERCIAL' ? 'CREDIT' : 'ONE_TIME'
        };
        handleAddCustomer(newCust);
      }

      handleSaveQuotation({
        ...quotation,
        status: 'ACCEPTED'
      });

      setSelectedInvoice(draftInvoice);
      setActiveTab('create-invoice');
    }
  };

  const handleDataRestored = (restored: {
    invoices: Invoice[];
    customers: Customer[];
    vendors: Vendor[];
    expenses: Expense[];
    adjustmentNotes: AdjustmentNote[];
    companyInfo?: CompanyInfo;
    users?: User[];
    quotations?: Quotation[];
    monthlyClosings?: MonthlySalesClosing[];
  }) => {
    setInvoices(restored.invoices);
    setCustomers(restored.customers);
    setVendors(restored.vendors);
    setExpenses(restored.expenses);
    setAdjustmentNotes(restored.adjustmentNotes);
    if (restored.quotations) {
      setQuotations(restored.quotations);
      safeStorage.setJSON('carryint_quotations', restored.quotations);
    }
    if (restored.monthlyClosings) {
      setMonthlyClosings(restored.monthlyClosings);
      safeStorage.setJSON('carryint_monthly_closings', restored.monthlyClosings);
    }
    if (restored.companyInfo) setCompanyInfo(restored.companyInfo);
    if (restored.users && restored.users.length > 0) setUsers(restored.users);

    safeStorage.setJSON('carryint_invoices', restored.invoices);
    safeStorage.setJSON('carryint_customers', restored.customers);
    safeStorage.setJSON('carryint_vendors', restored.vendors);
    safeStorage.setJSON('carryint_expenses', restored.expenses);
    safeStorage.setJSON('carryint_adjustment_notes', restored.adjustmentNotes);
    if (restored.companyInfo) safeStorage.setJSON('carryint_company_info', restored.companyInfo);
    if (restored.users && restored.users.length > 0) safeStorage.setJSON('carryint_users', restored.users);
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return (
          <Dashboard 
            invoices={invoices} 
            expenses={expenses} 
            adjustmentNotes={adjustmentNotes} 
            users={users} 
            customers={customers} 
            vendors={vendors} 
            closings={monthlyClosings}
            onOpenClosingModal={(m, editMode) => {
              setClosingModalTargetMonth(m);
              setClosingModalEditMode(!!editMode);
              setIsClosingModalOpen(true);
            }}
            onNavigate={setActiveTab}
            onInvoiceClick={(inv) => {
              setSelectedInvoice(inv);
              setActiveTab('view-invoice');
            }}
          />
        );
      case 'monthly-closing':
        return (
          <MonthlyClosingDashboard
            invoices={invoices}
            expenses={expenses}
            adjustmentNotes={adjustmentNotes}
            closings={monthlyClosings}
            currentUser={currentUser!}
            companyInfo={companyInfo}
            onOpenClosingModal={(m, editMode) => {
              setClosingModalTargetMonth(m);
              setClosingModalEditMode(!!editMode);
              setIsClosingModalOpen(true);
            }}
            onClosingsUpdated={(updated) => {
              setMonthlyClosings(updated);
            }}
            onNavigate={setActiveTab}
          />
        );
      case 'staff-dashboard':
        return (
          <StaffDashboard
            currentUser={currentUser!}
            invoices={invoices}
            quotations={quotations}
            onNavigate={setActiveTab}
            onInvoiceClick={(inv) => {
              setSelectedInvoice(inv);
              setActiveTab('view-invoice');
            }}
            onQuotationClick={(q) => {
              setSelectedQuotation(q);
              setActiveTab('view-quotation');
            }}
          />
        );
      case 'user-analytics':
        return (
          <UserAnalyticsDashboard
            users={users}
            invoices={invoices}
            quotations={quotations}
            expenses={expenses}
            adjustmentNotes={adjustmentNotes}
            currentUser={currentUser!}
            onNavigate={setActiveTab}
            onViewInvoice={(inv) => {
              setSelectedInvoice(inv);
              setActiveTab('view-invoice');
            }}
          />
        );
      case 'accounting-suite':
        return (
          <AccountantDashboard
            invoices={invoices}
            customers={customers}
            vendors={vendors}
            companyInfo={companyInfo}
            expenses={expenses}
            adjustmentNotes={adjustmentNotes}
            currentUser={currentUser!}
            onNavigate={setActiveTab}
            onInvoiceClick={(inv) => {
              setSelectedInvoice(inv);
              setActiveTab('view-invoice');
            }}
          />
        );
      case 'enquiries':
        return (
          <EnquiriesManagement
            enquiries={enquiries}
            quotations={quotations}
            users={users}
            currentUser={currentUser}
            companyInfo={companyInfo}
            signatures={representativeSignatures}
            automationConfig={enquiryAutomationConfig}
            searchQuery={searchQuery}
            onAddEnquiry={handleAddEnquiry}
            onUpdateEnquiry={handleUpdateEnquiry}
            onDeleteEnquiry={handleDeleteEnquiry}
            onSaveSignature={handleSaveSignature}
            onSaveAutomationConfig={handleSaveAutomationConfig}
            websiteForms={websiteForms}
            onSaveWebsiteForm={handleSaveWebsiteForm}
            onDeleteWebsiteForm={handleDeleteWebsiteForm}
            onCreateQuotationFromEnquiry={handleCreateQuotationFromEnquiry}
            onRefreshEnquiries={() => loadData(true)}
          />
        );
      case 'quotations':
        return (
          <QuotationManagement
            quotations={quotations}
            onAddNew={() => {
              setEditingQuotation(null);
              setQuotationPrefillEnquiry(null);
              setActiveTab('create-quotation');
            }}
            onView={(q) => {
              setSelectedQuotation(q);
              setActiveTab('view-quotation');
            }}
            onEdit={(q) => {
              setEditingQuotation(q);
              setQuotationPrefillEnquiry(null);
              setActiveTab('create-quotation');
            }}
            onDelete={handleDeleteQuotation}
            onDuplicate={handleDuplicateQuotation}
            onConvertToInvoice={handleConvertToInvoice}
            searchQuery={searchQuery}
            currentUser={currentUser}
            users={users}
          />
        );
      case 'create-quotation':
        return (
          <QuotationForm
            initialQuotation={editingQuotation}
            prefillEnquiry={quotationPrefillEnquiry}
            existingQuotations={quotations}
            customers={customers}
            companyInfo={companyInfo}
            onSave={handleSaveQuotation}
            onCancel={() => {
              setEditingQuotation(null);
              setQuotationPrefillEnquiry(null);
              setActiveTab('quotations');
            }}
            currentUserId={currentUser?.id}
            currentUserName={currentUser?.name}
            currentUser={currentUser}
            users={users}
          />
        );
      case 'view-quotation':
        return selectedQuotation ? (
          <QuotationPreview
            quotation={selectedQuotation}
            companyInfo={companyInfo}
            onBack={() => setActiveTab('quotations')}
            onEdit={(q) => {
              setEditingQuotation(q);
              setActiveTab('create-quotation');
            }}
            onConvertToInvoice={handleConvertToInvoice}
          />
        ) : (
          <div className="p-8 text-center text-gray-500">
            <p>No quotation selected</p>
            <button
              onClick={() => setActiveTab('quotations')}
              className="mt-3 px-4 py-2 bg-orange-600 text-white rounded-lg text-xs font-bold"
            >
              Back to Quotations
            </button>
          </div>
        );
      case 'create-invoice':
        return (
          <InvoiceForm
            onSave={handleSaveInvoice}
            customers={customers}
            vendors={vendors}
            companyInfo={companyInfo}
            editingInvoice={selectedInvoice}
            currentUser={currentUser}
          />
        );
      case 'view-invoice':
        return selectedInvoice ? (
          <div className="space-y-3 print:space-y-0">
            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 mb-2 sm:mb-4 no-print bg-white sm:bg-transparent p-2 sm:p-0 rounded-xl border sm:border-0 border-gray-100 shadow-sm sm:shadow-none">
              <button
                onClick={() => setActiveTab('invoices')}
                className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center gap-1"
              >
                <ArrowLeft size={14} />
                <span>Back to Invoices</span>
              </button>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  onClick={() => setCarrierModalInvoice(selectedInvoice)}
                  className="bg-slate-900 hover:bg-slate-800 text-white px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold shadow-sm transition-all flex items-center gap-1.5"
                >
                  <Truck size={14} />
                  <span>Update Carrier / AWB</span>
                </button>
                {selectedInvoice.status === 'PAID' && (
                  <button
                    onClick={() => setActiveTab('view-receipt')}
                    className="bg-green-600 hover:bg-green-700 text-white px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold shadow-sm transition-all"
                  >
                    View Receipt
                  </button>
                )}
                <button
                  onClick={() => {
                    document.title = selectedInvoice.invoiceNumber;
                    setTimeout(() => {
                      window.print();
                    }, 50);
                  }}
                  className="bg-orange-600 hover:bg-orange-700 text-white px-3.5 sm:px-5 py-1.5 rounded-lg text-xs sm:text-sm font-black shadow-md transition-all flex items-center gap-1.5"
                >
                  <Printer size={14} />
                  <span>Print / Save PDF</span>
                </button>
              </div>
            </div>
            <InvoicePreview 
              invoice={selectedInvoice} 
              companyInfo={companyInfo} 
              adjustmentNotes={adjustmentNotes}
              onOpenCarrierModal={(inv) => setCarrierModalInvoice(inv)}
            />
          </div>
        ) : <p>No invoice selected</p>;
      case 'view-receipt':
        return selectedInvoice ? (
          <div className="space-y-3 print:space-y-0">
            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 mb-2 sm:mb-4 no-print bg-white sm:bg-transparent p-2 sm:p-0 rounded-xl border sm:border-0 border-gray-100 shadow-sm sm:shadow-none">
              <button
                onClick={() => setActiveTab('invoices')}
                className="bg-gray-100 hover:bg-gray-200 text-gray-700 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition-colors flex items-center gap-1"
              >
                <ArrowLeft size={14} />
                <span>Back to Invoices</span>
              </button>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  onClick={() => setActiveTab('view-invoice')}
                  className="bg-orange-600 hover:bg-orange-700 text-white px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-bold shadow-sm transition-all"
                >
                  View Invoice
                </button>
                <button
                  onClick={() => {
                    const receiptNo = `RCP-${selectedInvoice.invoiceNumber.split('-')[1] || selectedInvoice.invoiceNumber}`;
                    document.title = receiptNo;
                    setTimeout(() => {
                      window.print();
                    }, 50);
                  }}
                  className="bg-green-600 hover:bg-green-700 text-white px-3.5 sm:px-5 py-1.5 rounded-lg text-xs sm:text-sm font-black shadow-md transition-all flex items-center gap-1.5"
                >
                  <Printer size={14} />
                  <span>Print Receipt</span>
                </button>
              </div>
            </div>
            <PaymentReceipt invoice={selectedInvoice} companyInfo={companyInfo} />
          </div>
        ) : <p>No receipt available</p>;
      case 'tracking':
        return (
          <TrackingManagement
            invoices={invoices}
            companyInfo={companyInfo}
            currentUser={currentUser}
            onOpenCarrierModal={(inv) => setCarrierModalInvoice(inv)}
            onViewInvoice={(inv) => {
              setSelectedInvoice(inv);
              setActiveTab('view-invoice');
            }}
            onViewReceipt={(inv) => {
              setSelectedInvoice(inv);
              setActiveTab('view-receipt');
            }}
          />
        );
      case 'invoices':
        const filteredInvoices = invoices.filter(inv => {
          const matchesSearch = inv.invoiceNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
            inv.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            (inv.awbNumber && inv.awbNumber.toLowerCase().includes(searchQuery.toLowerCase())) ||
            (inv.carrierTrackingNumber && inv.carrierTrackingNumber.toLowerCase().includes(searchQuery.toLowerCase()));
          
          const matchesCustomer = !searchQuery || inv.customerName.toLowerCase().includes(searchQuery.toLowerCase());
          const matchesStatus = invoiceFilterStatus === 'ALL' || inv.status === invoiceFilterStatus;
          const matchesDate = !invoiceFilterDate || inv.date.startsWith(invoiceFilterDate);
          const matchesMonth = !invoiceFilterMonth || inv.date.startsWith(invoiceFilterMonth);
          const matchesCreator = invoiceFilterCreator === 'ALL' || 
            inv.createdBy === invoiceFilterCreator || 
            inv.createdByName?.toLowerCase() === invoiceFilterCreator.toLowerCase();

          return matchesSearch && matchesStatus && matchesDate && matchesMonth && matchesCreator;
        });
        return (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-gray-50 flex flex-col gap-3">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="text-lg font-black text-gray-900">All Tax Invoices & Logistics</h3>
                  <p className="text-xs text-gray-500">View invoices, track Air Waybill numbers, and assign carrier logistics post-payment.</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setActiveTab('tracking')}
                    className="bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-1.5 rounded-lg text-xs font-black shadow-sm transition-all flex items-center gap-1.5"
                  >
                    <Truck size={14} />
                    <span>Tracking Portal</span>
                  </button>
                  <button
                    onClick={() => { setActiveTab('create-invoice'); setSearchQuery(''); setSelectedInvoice(null); }}
                    className="bg-orange-600 hover:bg-orange-500 text-white px-3.5 py-1.5 rounded-lg text-xs font-black shadow-md transition-all flex items-center gap-1.5"
                  >
                    <PlusCircle size={15} />
                    <span>Create New</span>
                  </button>
                </div>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 bg-gray-50 p-3 rounded-xl">
                <div>
                  <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Customer / AWB / Inv #</label>
                  <input
                    type="text"
                    placeholder="Search AWB or invoice..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs outline-none focus:ring-2 focus:ring-orange-500 bg-white"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Created By Staff</label>
                  <select
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs outline-none focus:ring-2 focus:ring-orange-500 font-bold bg-white"
                    value={invoiceFilterCreator}
                    onChange={(e) => setInvoiceFilterCreator(e.target.value)}
                  >
                    <option value="ALL">All Staff Members</option>
                    {users.map(u => (
                      <option key={u.id} value={u.name}>👤 {u.name} ({u.role})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Specific Date</label>
                  <input
                    type="date"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs outline-none focus:ring-2 focus:ring-orange-500 bg-white"
                    value={invoiceFilterDate}
                    onChange={(e) => setInvoiceFilterDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Filter by Month</label>
                  <input
                    type="month"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs outline-none focus:ring-2 focus:ring-orange-500 bg-white"
                    value={invoiceFilterMonth}
                    onChange={(e) => setInvoiceFilterMonth(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Payment Status</label>
                  <select
                    className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs outline-none focus:ring-2 focus:ring-orange-500 font-bold bg-white"
                    value={invoiceFilterStatus}
                    onChange={(e) => setInvoiceFilterStatus(e.target.value as any)}
                  >
                    <option value="ALL">All Status</option>
                    <option value="PAID">PAID</option>
                    <option value="UNPAID">UNPAID</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-[10px] font-black text-gray-400 uppercase tracking-widest border-b border-gray-100">
                  <tr>
                    <th className="px-4 py-2.5">Invoice No</th>
                    <th className="px-4 py-2.5">Created By</th>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Carrier / AWB</th>
                    <th className="px-4 py-2.5">From</th>
                    <th className="px-4 py-2.5">To</th>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Total Amount</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-medium">
                  {filteredInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="text-center py-16 text-gray-400">
                        {searchQuery ? `No invoices matching "${searchQuery}"` : "No invoices found for this selection."}
                      </td>
                    </tr>
                  ) : (
                    sortInvoicesByNewestCreated(filteredInvoices).map(inv => {
                      const carrierTrkUrl = getCarrierTrackingUrl(inv.carrier, inv.carrierTrackingNumber);
                      return (
                        <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                          <td className="px-4 py-3 font-black text-gray-900">{inv.invoiceNumber}</td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 border border-slate-200">
                              👤 {inv.createdByName || 'Admin'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-700 font-bold">{inv.customerName}</td>
                          <td className="px-4 py-3">
                            {inv.carrierTrackingNumber ? (
                              <div className="flex flex-col">
                                <div className="flex items-center gap-1">
                                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-800 text-white">
                                    {inv.carrier || 'CARRIER'}
                                  </span>
                                  {carrierTrkUrl ? (
                                    <a
                                      href={carrierTrkUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[11px] font-mono font-bold text-orange-600 hover:underline inline-flex items-center gap-0.5"
                                      title="Open Carrier Live Tracking"
                                    >
                                      {inv.carrierTrackingNumber} <ExternalLink size={10} />
                                    </a>
                                  ) : (
                                    <span className="text-[11px] font-mono font-bold text-slate-800">{inv.carrierTrackingNumber}</span>
                                  )}
                                </div>
                                <span className="text-[9px] font-mono text-gray-400 mt-0.5">
                                  {inv.awbNumber || 'PENDING'}
                                </span>
                              </div>
                            ) : (
                              <button
                                onClick={() => setCarrierModalInvoice(inv)}
                                className={`text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-lg border flex items-center gap-1 transition-all ${
                                  inv.status === 'PAID'
                                    ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200 shadow-sm'
                                    : 'bg-gray-100 text-gray-700 border-gray-200 hover:bg-gray-200'
                                }`}
                              >
                                <Truck size={12} className={inv.status === 'PAID' ? 'text-amber-700' : 'text-gray-500'} />
                                <span>{inv.status === 'PAID' ? '⚡ Assign AWB' : '+ Add AWB'}</span>
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-100 uppercase">
                              {inv.items[0]?.coo || 'N/A'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 uppercase">
                              {inv.destinationCountry}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-500 font-bold">{new Date(inv.date).toLocaleDateString()}</td>
                          <td className="px-4 py-3">
                            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${inv.status === 'PAID' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                              {inv.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="font-black text-gray-900">{inv.totalAmount.toFixed(2)} AED</div>
                            {(() => {
                              const linked = adjustmentNotes.filter(n => n.originalInvoiceId === inv.id);
                              if (linked.length > 0) {
                                const credits = linked.filter(n => n.type === 'CREDIT').reduce((sum, n) => sum + n.amount, 0);
                                const debits = linked.filter(n => n.type === 'DEBIT').reduce((sum, n) => sum + n.amount, 0);
                                const adjusted = inv.totalAmount + debits - credits;
                                return (
                                  <div className="text-[10px] font-black text-blue-600 mt-0.5 whitespace-nowrap">
                                    Adjusted: {adjusted.toFixed(2)} AED
                                  </div>
                                );
                              }
                              return null;
                            })()}
                          </td>
                          <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-2.5 items-center">
                            <button
                              onClick={() => { setSelectedInvoice(inv); setActiveTab('view-invoice'); setSearchQuery(''); }}
                              className="text-orange-600 font-bold hover:underline"
                            >
                              View
                            </button>
                            {inv.status === 'PAID' && (
                              <button
                                onClick={() => { setSelectedInvoice(inv); setActiveTab('view-receipt'); setSearchQuery(''); }}
                                className="text-green-600 font-bold hover:underline"
                              >
                                Receipt
                              </button>
                            )}
                            <button
                              onClick={() => setCarrierModalInvoice(inv)}
                              className="text-indigo-600 font-bold hover:underline"
                              title="Update Carrier AWB / Milestones"
                            >
                              {inv.carrierTrackingNumber ? 'Tracking' : 'AWB'}
                            </button>
                            <button
                              onClick={() => handleEditInvoice(inv)}
                              className="text-blue-600 font-bold hover:underline"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => handleDeleteInvoice(inv.id)}
                              className="text-red-600 font-bold hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            </div>
          </div>
        );
      case 'customers':
        return (
          <CustomerManagement 
            searchQuery={searchQuery} 
            customers={customers} 
            invoices={invoices} 
            adjustmentNotes={adjustmentNotes}
            onAdd={handleAddCustomer} 
            onEdit={handleEditCustomer} 
            onDelete={handleDeleteCustomer} 
            onUpdateInvoiceStatus={handleUpdateInvoiceStatus} 
            onInvoiceClick={(inv) => {
              setSelectedInvoice(inv);
              setActiveTab('view-invoice');
            }}
          />
        );
      case 'reports':
        return (
          <FinancialReports 
            invoices={invoices} 
            customers={customers} 
            vendors={vendors} 
            companyInfo={companyInfo} 
            expenses={expenses} 
            adjustmentNotes={adjustmentNotes}
          />
        );
      case 'vendors':
        const filteredVendors = vendors.filter(v => 
          v.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          v.contact.toLowerCase().includes(searchQuery.toLowerCase())
        );
        if (selectedVendor) {
          const vendorInvoices = invoices.filter(inv => inv.vendorId === selectedVendor.id);
          
          let displayedInvoices = [...vendorInvoices];
          if (vendorInvoiceFilter === 'UNPAID') {
            displayedInvoices = vendorInvoices.filter(inv => inv.vendorStatus !== 'PAID');
          } else if (vendorInvoiceFilter === 'PAID_LATEST') {
            displayedInvoices = vendorInvoices
              .filter(inv => inv.vendorStatus === 'PAID')
              .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          }
          
          const filteredSet = selectedVendorInvoiceIds.length > 0
            ? displayedInvoices.filter(inv => selectedVendorInvoiceIds.includes(inv.id))
            : displayedInvoices;

          const totalBilled = filteredSet.reduce((s, i) => s + (i.vendorCost || 0), 0);
          const totalPaid = filteredSet.reduce((s, i) => s + (i.vendorStatus === 'PAID' ? (i.vendorCost || 0) : (i.vendorStatus === 'PARTIAL' ? (i.vendorPaidAmount || 0) : 0)), 0);
          const totalPayable = filteredSet.reduce((s, i) => s + (i.vendorStatus === 'PAID' ? 0 : (i.vendorStatus === 'PARTIAL' ? Math.max(0, (i.vendorCost || 0) - (i.vendorPaidAmount || 0)) : (i.vendorCost || 0))), 0);

          // Notes linked to vendor or vendor's invoices
          const vendorNotes = adjustmentNotes.filter(n =>
            (n.vendorId && n.vendorId === selectedVendor.id) ||
            vendorInvoices.some(vInv => vInv.id === n.originalInvoiceId)
          );
          const vendorCreditNotes = vendorNotes.filter(n => n.type === 'CREDIT');
          const vendorDebitNotes = vendorNotes.filter(n => n.type === 'DEBIT');

          const availableVendorNotes = vendorNotes.filter(n =>
            (includeVendorCreditNotes && n.type === 'CREDIT') ||
            (includeVendorDebitNotes && n.type === 'DEBIT')
          );

          const activeVendorNotes = selectedVendorNoteIds.length > 0
            ? availableVendorNotes.filter(n => selectedVendorNoteIds.includes(n.id))
            : availableVendorNotes;

          const totalVendorDebits = (includeVendorDebitNotes ? activeVendorNotes.filter(n => n.type === 'DEBIT') : [])
            .reduce((s, n) => s + n.amount, 0);
          const totalVendorCredits = (includeVendorCreditNotes ? activeVendorNotes.filter(n => n.type === 'CREDIT' && n.creditAction !== 'REFUND') : [])
            .reduce((s, n) => s + n.amount, 0);

          const netPayable = Math.max(0, totalPayable + totalVendorDebits - totalVendorCredits);

          const handleSelectAllVendors = (e: React.ChangeEvent<HTMLInputElement>) => {
            if (e.target.checked) {
              setSelectedVendorInvoiceIds(displayedInvoices.map(inv => inv.id));
            } else {
              setSelectedVendorInvoiceIds([]);
            }
          };

          const toggleVendorInvoiceSelection = (id: string) => {
            setSelectedVendorInvoiceIds(prev =>
              prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
            );
          };

          return (
            <div className="space-y-6">
              <div className="flex justify-between items-center no-print">
                <button
                  onClick={() => {
                    setSelectedVendor(null);
                    setSelectedVendorInvoiceIds([]);
                    setIncludeVendorCreditNotes(false);
                    setIncludeVendorDebitNotes(false);
                    setSelectedVendorNoteIds([]);
                  }}
                  className="flex items-center gap-2 text-gray-500 hover:text-slate-900 font-bold"
                >
                  <ArrowLeft size={20} /> Back to Vendors
                </button>
                <button
                  onClick={() => {
                    if (selectedVendor) {
                      document.title = `Vendor_Statement_${selectedVendor.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_${new Date().toISOString().split('T')[0]}`;
                    }
                    setTimeout(() => {
                      window.print();
                    }, 50);
                  }}
                  className="bg-slate-900 text-white px-4 py-2 rounded-lg font-bold flex items-center gap-2"
                >
                  <Printer size={18} /> Print Statement
                </button>
              </div>

              <div className="bg-white p-6 sm:p-8 max-w-5xl mx-auto rounded-2xl shadow-sm border border-gray-100 invoice-container soa-container">
                <div className="flex flex-col sm:flex-row print-flex-between-start justify-between items-start mb-8 pb-6 border-b border-gray-100 gap-4">
                  <div>
                    <h2 className="text-2xl sm:text-3xl font-black text-gray-900 mb-1">Vendor Statement</h2>
                    <p className="text-gray-500 font-bold uppercase tracking-widest text-xs">Accounts Payable Ledger</p>
                  </div>
                  <div className="flex flex-wrap sm:flex-nowrap print-flex-row gap-3 sm:gap-6 text-right print-text-right">
                    <div className="bg-gray-50 p-3 rounded-xl border border-gray-100">
                      <p className="text-xs text-gray-400 font-black uppercase tracking-widest">Total Billed</p>
                      <p className="text-lg font-black text-gray-800">{totalBilled.toFixed(2)} AED</p>
                    </div>
                    <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-100">
                      <p className="text-xs text-emerald-600 font-black uppercase tracking-widest">Paid Amount</p>
                      <p className="text-lg font-black text-emerald-700">{totalPaid.toFixed(2)} AED</p>
                    </div>
                    <div className="bg-red-50 p-3 rounded-xl border border-red-100">
                      <p className="text-xs text-red-500 font-black uppercase tracking-widest">Outstanding Payable</p>
                      <p className="text-xl font-black text-red-600">{netPayable.toFixed(2)} AED</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row print-flex-between-start justify-between items-start gap-6 mb-8">
                  <div>
                    <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Vendor Details</h4>
                    <p className="font-bold text-lg text-gray-900 leading-tight">{selectedVendor.name}</p>
                    <p className="text-sm text-gray-500 max-w-sm mt-1">{selectedVendor.address}</p>
                    <p className="text-xs text-gray-500 font-medium mt-1">Contact: <span className="font-bold text-gray-700">{selectedVendor.contact}</span></p>
                    {selectedVendor.vatNumber && <p className="text-xs text-orange-600 font-bold mt-1">VAT/TRN: {selectedVendor.vatNumber}</p>}
                  </div>
                  <div className="text-left sm:text-right print-text-right">
                    <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5">Statement Date</h4>
                    <p className="font-bold text-base text-gray-900">{new Date().toLocaleDateString()}</p>
                  </div>
                </div>

                <div className="mb-6 flex flex-wrap justify-between items-center gap-3 no-print">
                  <h3 className="font-black text-gray-900 flex items-center gap-2 uppercase tracking-widest text-sm">
                    <Truck size={18} className="text-orange-500" />
                    Transaction History
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 sm:gap-6">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showVendorDescriptions}
                        onChange={() => setShowVendorDescriptions(!showVendorDescriptions)}
                        className="w-4 h-4 accent-orange-500"
                      />
                      <span className="text-xs font-bold text-gray-600">Show Descriptions</span>
                    </label>
                    <label className={`flex items-center gap-2 cursor-pointer px-2.5 py-1 rounded-lg border transition-colors ${
                      includeVendorCreditNotes ? 'bg-blue-100/70 border-blue-400 text-blue-900' : 'bg-blue-50/50 border-blue-200 text-blue-700 hover:bg-blue-50'
                    }`}>
                      <input
                        type="checkbox"
                        checked={includeVendorCreditNotes}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIncludeVendorCreditNotes(checked);
                          if (checked) {
                            const creditIds = vendorCreditNotes.map(n => n.id);
                            setSelectedVendorNoteIds(prev => Array.from(new Set([...prev, ...creditIds])));
                          } else {
                            setSelectedVendorNoteIds(prev => prev.filter(id => !vendorCreditNotes.some(n => n.id === id)));
                          }
                        }}
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                      <span className="text-xs font-bold">
                        Include Credit Notes {vendorCreditNotes.length > 0 ? `(${vendorCreditNotes.length})` : ''}
                      </span>
                    </label>
                    <label className={`flex items-center gap-2 cursor-pointer px-2.5 py-1 rounded-lg border transition-colors ${
                      includeVendorDebitNotes ? 'bg-purple-100/70 border-purple-400 text-purple-900' : 'bg-purple-50/50 border-purple-200 text-purple-700 hover:bg-purple-50'
                    }`}>
                      <input
                        type="checkbox"
                        checked={includeVendorDebitNotes}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setIncludeVendorDebitNotes(checked);
                          if (checked) {
                            const debitIds = vendorDebitNotes.map(n => n.id);
                            setSelectedVendorNoteIds(prev => Array.from(new Set([...prev, ...debitIds])));
                          } else {
                            setSelectedVendorNoteIds(prev => prev.filter(id => !vendorDebitNotes.some(n => n.id === id)));
                          }
                        }}
                        className="w-4 h-4 accent-purple-600 cursor-pointer"
                      />
                      <span className="text-xs font-bold">
                        Include Debit Notes {vendorDebitNotes.length > 0 ? `(${vendorDebitNotes.length})` : ''}
                      </span>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-gray-600">Filter Invoices:</span>
                      <select
                        value={vendorInvoiceFilter}
                        onChange={(e) => setVendorInvoiceFilter(e.target.value as any)}
                        className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs outline-none focus:ring-2 focus:ring-orange-500 font-bold bg-white text-gray-700 cursor-pointer shadow-sm"
                      >
                        <option value="ALL">All Invoices</option>
                        <option value="UNPAID">Unpaid & Partial Only</option>
                        <option value="PAID_LATEST">Latest Paid</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="table-responsive-wrapper rounded-xl border border-gray-100">
                  <table className="w-full text-left min-w-[750px]">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="px-4 py-4 no-print w-10">
                        <input
                          type="checkbox"
                          checked={displayedInvoices.length > 0 && selectedVendorInvoiceIds.length === displayedInvoices.length}
                          onChange={handleSelectAllVendors}
                          className="w-4 h-4 accent-orange-500 cursor-pointer"
                        />
                      </th>
                      <th className="px-4 py-4 text-[10px] font-black uppercase">Invoice No</th>
                      <th className="px-4 py-4 text-[10px] font-black uppercase">From</th>
                      <th className="px-4 py-4 text-[10px] font-black uppercase">To</th>
                      <th className="px-4 py-4 text-[10px] font-black uppercase">Date & Aging</th>
                      <th className="px-4 py-4 text-[10px] font-black uppercase text-right">Vendor Cost</th>
                      <th className="px-4 py-4 text-[10px] font-black uppercase text-right">Paid Amount</th>
                      <th className="px-4 py-4 text-[10px] font-black uppercase text-right">Balance Due</th>
                      <th className="px-4 py-4 text-[10px] font-black uppercase text-center">Status / Payment Ref</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 border-b border-gray-100">
                    {displayedInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="text-center py-20 text-gray-400 font-medium">No records found for this selection.</td>
                      </tr>
                    ) : (
                      displayedInvoices.map(inv => {
                        const paid = inv.vendorStatus === 'PAID' ? inv.vendorCost : (inv.vendorStatus === 'PARTIAL' ? (inv.vendorPaidAmount || 0) : 0);
                        const balance = inv.vendorStatus === 'PAID' ? 0 : (inv.vendorStatus === 'PARTIAL' ? Math.max(0, inv.vendorCost - (inv.vendorPaidAmount || 0)) : inv.vendorCost);
                        const statusColor = inv.vendorStatus === 'PAID'
                          ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 border-emerald-300'
                          : inv.vendorStatus === 'PARTIAL'
                            ? 'bg-amber-100 text-amber-800 hover:bg-amber-200 border-amber-300'
                            : 'bg-red-100 text-red-700 hover:bg-red-200 border-red-300';

                        return (
                          <tr 
                            key={inv.id}
                            className={`${selectedVendorInvoiceIds.length > 0 && !selectedVendorInvoiceIds.includes(inv.id) ? 'no-print opacity-40' : ''} hover:bg-gray-50 transition-colors`}
                          >
                            <td className="px-4 py-5 no-print">
                              <input
                                type="checkbox"
                                checked={selectedVendorInvoiceIds.includes(inv.id)}
                                onChange={() => toggleVendorInvoiceSelection(inv.id)}
                                className="w-4 h-4 accent-orange-500 cursor-pointer"
                              />
                            </td>
                            <td className="px-4 py-5 font-bold text-gray-900">
                              <div>{inv.invoiceNumber}</div>
                              {showVendorDescriptions && inv.items && inv.items.length > 0 && (
                                <div className="text-xs text-gray-500 font-normal mt-1 space-y-0.5 max-w-xs">
                                  {inv.items.map((item, idx) => (
                                    <div key={idx} className="border-l-2 border-orange-200 pl-2">
                                      {item.description}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-5">
                              <span className="text-[10px] font-black px-2 py-1 rounded bg-orange-50 text-orange-700 border border-orange-100 uppercase">
                                {inv.items[0]?.coo || 'N/A'}
                              </span>
                            </td>
                            <td className="px-4 py-5">
                              <span className="text-[10px] font-black px-2 py-1 rounded bg-blue-50 text-blue-700 border border-blue-100 uppercase">
                                {inv.destinationCountry}
                              </span>
                            </td>
                            <td className="px-4 py-5 text-gray-600 text-sm">
                              <div className="font-bold text-gray-800">{new Date(inv.date).toLocaleDateString()}</div>
                              <div className="text-[11px] font-medium text-orange-600 mt-0.5 whitespace-nowrap">
                                {getInvoiceAging(inv.date, inv.vendorStatus === 'PAID', inv.vendorPaymentDate)}
                              </div>
                            </td>
                            <td className="px-4 py-5 text-right font-black text-gray-900">{inv.vendorCost.toFixed(2)} AED</td>
                            <td className="px-4 py-5 text-right font-bold text-emerald-600">{paid.toFixed(2)} AED</td>
                            <td className="px-4 py-5 text-right font-black text-red-600">{balance.toFixed(2)} AED</td>
                            <td className="px-4 py-5 text-center">
                              <div className="flex flex-col items-center gap-1">
                                <button
                                  onClick={() => openVendorPaymentModal(inv)}
                                  className={`text-[10px] font-black px-3 py-1.5 rounded-full transition-all hover:scale-105 active:scale-95 no-print border w-fit shadow-sm ${statusColor}`}
                                  title="Click to update vendor payment amount, date & ref"
                                >
                                  {inv.vendorStatus || 'UNPAID'} ✏️
                                </button>
                                <span className={`print-only text-[10px] font-black px-3 py-1.5 rounded-full border ${statusColor}`}>
                                  {inv.vendorStatus || 'UNPAID'}
                                </span>
                                {inv.vendorPaymentDate && (
                                  <div className="text-[10px] text-gray-500 font-bold space-y-0.5">
                                    <div className="underline decoration-dashed">
                                      📅 {new Date(inv.vendorPaymentDate).toLocaleDateString()}
                                    </div>
                                    {inv.vendorTransactionReference && (
                                      <div className="text-blue-600">
                                        🔖 {inv.vendorTransactionReference}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-gray-50 border-t border-gray-200">
                      <td className="no-print w-10"></td>
                      <td colSpan={4} className="px-4 py-4 text-right text-xs font-black text-gray-500 uppercase">
                        Invoice Totals
                      </td>
                      <td className="px-4 py-4 text-right font-black text-base text-gray-900">
                        {totalBilled.toFixed(2)} AED
                      </td>
                      <td className="px-4 py-4 text-right font-black text-base text-emerald-600">
                        {totalPaid.toFixed(2)} AED
                      </td>
                      <td className="px-4 py-4 text-right font-black text-base text-red-600">
                        {totalPayable.toFixed(2)} AED
                      </td>
                      <td></td>
                    </tr>
                    {includeVendorCreditNotes && totalVendorCredits > 0 && (
                      <tr className="bg-blue-50/60 text-blue-900 border-t border-blue-100">
                        <td className="no-print w-10"></td>
                        <td colSpan={6} className="px-4 py-3 text-right text-xs font-bold uppercase">
                          Less: Vendor Credit Notes Applied
                        </td>
                        <td className="px-4 py-3 text-right font-black text-sm text-blue-700">
                          - {totalVendorCredits.toFixed(2)} AED
                        </td>
                        <td></td>
                      </tr>
                    )}
                    {includeVendorDebitNotes && totalVendorDebits > 0 && (
                      <tr className="bg-purple-50/60 text-purple-900 border-t border-purple-100">
                        <td className="no-print w-10"></td>
                        <td colSpan={6} className="px-4 py-3 text-right text-xs font-bold uppercase">
                          Add: Vendor Debit Notes Applied
                        </td>
                        <td className="px-4 py-3 text-right font-black text-sm text-purple-700">
                          + {totalVendorDebits.toFixed(2)} AED
                        </td>
                        <td></td>
                      </tr>
                    )}
                    {((includeVendorCreditNotes && totalVendorCredits > 0) || (includeVendorDebitNotes && totalVendorDebits > 0)) && (
                      <tr className="bg-gray-100 border-t-2 border-gray-300">
                        <td className="no-print w-10"></td>
                        <td colSpan={6} className="px-4 py-4 text-right text-xs font-black text-gray-800 uppercase tracking-wider">
                          Net Outstanding Payable
                        </td>
                        <td className="px-4 py-4 text-right font-black text-red-600 text-lg">
                          {netPayable.toFixed(2)} AED
                        </td>
                        <td></td>
                      </tr>
                    )}
                  </tfoot>
                </table>
              </div>

                {(includeVendorCreditNotes || includeVendorDebitNotes) && availableVendorNotes.length > 0 && (
                  <div className="mt-8 pt-8 border-t border-gray-100">
                    <div className="flex justify-between items-center mb-4">
                      <div>
                        <h3 className="font-black text-gray-900 flex items-center gap-2 uppercase tracking-widest text-sm">
                          <FileText size={18} className="text-orange-500" />
                          Linked Credit & Debit Notes
                        </h3>
                        <p className="text-xs text-gray-400 font-medium mt-0.5 no-print">
                          Select which notes to include in the vendor statement balance and printout
                        </p>
                      </div>
                      <span className="text-xs font-bold text-gray-500 no-print">
                        {selectedVendorNoteIds.filter(id => availableVendorNotes.some(n => n.id === id)).length} of {availableVendorNotes.length} notes selected
                      </span>
                    </div>
                    <div className="table-responsive-wrapper rounded-xl border border-gray-100">
                      <table className="w-full text-left min-w-[650px]">
                      <thead>
                        <tr className="bg-slate-900 text-white text-[10px] font-black uppercase">
                          <th className="px-4 py-3 no-print w-10">
                            <input
                              type="checkbox"
                              checked={availableVendorNotes.length > 0 && availableVendorNotes.every(n => selectedVendorNoteIds.includes(n.id))}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedVendorNoteIds(prev => Array.from(new Set([...prev, ...availableVendorNotes.map(n => n.id)])));
                                } else {
                                  setSelectedVendorNoteIds(prev => prev.filter(id => !availableVendorNotes.some(n => n.id === id)));
                                }
                              }}
                              className="w-4 h-4 accent-orange-500 cursor-pointer"
                              title="Select/Deselect All Notes"
                            />
                          </th>
                          <th className="px-4 py-3">Note Number</th>
                          <th className="px-4 py-3">Type</th>
                          <th className="px-4 py-3">Date</th>
                          <th className="px-4 py-3">Ref Invoice</th>
                          <th className="px-4 py-3">Reason</th>
                          <th className="px-4 py-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 border-b">
                        {availableVendorNotes.map(note => {
                          const isSelected = selectedVendorNoteIds.includes(note.id);
                          return (
                            <tr
                              key={note.id}
                              className={`hover:bg-gray-50 text-xs transition-colors ${!isSelected ? 'no-print opacity-40' : ''}`}
                            >
                              <td className="px-4 py-4 no-print">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => {
                                    setSelectedVendorNoteIds(prev =>
                                      prev.includes(note.id) ? prev.filter(id => id !== note.id) : [...prev, note.id]
                                    );
                                  }}
                                  className="w-4 h-4 accent-orange-500 cursor-pointer"
                                />
                              </td>
                              <td className="px-4 py-4 font-bold text-gray-900">{note.noteNumber}</td>
                              <td className="px-4 py-4">
                                <span className={`text-[9px] font-black px-2.5 py-1 rounded-full uppercase ${
                                  note.type === 'CREDIT' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                                }`}>
                                  {note.type}
                                </span>
                              </td>
                              <td className="px-4 py-4 text-gray-600 font-bold">{new Date(note.date).toLocaleDateString()}</td>
                              <td className="px-4 py-4 text-orange-600 font-bold">{note.originalInvoiceNumber}</td>
                              <td className="px-4 py-4 text-gray-500 font-medium">{note.reason}</td>
                              <td className="px-4 py-4 text-right font-black text-gray-900">{note.amount.toFixed(2)} AED</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    </div>
                  </div>
                )}
              </div>

              {/* Vendor Payment Edit Modal */}
              {vendorPaymentModalInvoice && (
                <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 animate-in fade-in">
                  <div className="bg-white rounded-2xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-gray-100 space-y-6">
                    <div className="flex justify-between items-start border-b border-gray-100 pb-4">
                      <div>
                        <h3 className="text-xl font-black text-gray-900">Update Vendor Payment</h3>
                        <p className="text-xs text-gray-500 font-bold mt-0.5">
                          Invoice #{vendorPaymentModalInvoice.invoiceNumber} • Vendor: {vendorPaymentModalInvoice.vendorName || selectedVendor.name}
                        </p>
                      </div>
                      <button
                        onClick={() => setVendorPaymentModalInvoice(null)}
                        className="text-gray-400 hover:text-gray-600 text-xl font-bold"
                      >
                        ✕
                      </button>
                    </div>

                    <div className="bg-gray-50 p-4 rounded-xl flex justify-between items-center">
                      <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Total Vendor Freight Bill</span>
                      <span className="text-lg font-black text-gray-900">{vendorPaymentModalInvoice.vendorCost.toFixed(2)} AED</span>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-black text-gray-700 uppercase tracking-widest mb-2">Select Payment Status</label>
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setModalVendorStatus('UNPAID');
                              setModalVendorPaidAmount(0);
                            }}
                            className={`py-2.5 px-3 rounded-xl text-xs font-black border transition-all ${
                              modalVendorStatus === 'UNPAID'
                                ? 'bg-red-500 text-white border-red-600 shadow-md'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            🔴 UNPAID
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setModalVendorStatus('PARTIAL');
                              if (modalVendorPaidAmount === 0 || modalVendorPaidAmount >= vendorPaymentModalInvoice.vendorCost) {
                                setModalVendorPaidAmount(Math.round(vendorPaymentModalInvoice.vendorCost / 2));
                              }
                            }}
                            className={`py-2.5 px-3 rounded-xl text-xs font-black border transition-all ${
                              modalVendorStatus === 'PARTIAL'
                                ? 'bg-amber-500 text-white border-amber-600 shadow-md'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            🟡 PARTIAL
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setModalVendorStatus('PAID');
                              setModalVendorPaidAmount(vendorPaymentModalInvoice.vendorCost);
                            }}
                            className={`py-2.5 px-3 rounded-xl text-xs font-black border transition-all ${
                              modalVendorStatus === 'PAID'
                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-md'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            🟢 FULLY PAID
                          </button>
                        </div>
                      </div>

                      {modalVendorStatus === 'PARTIAL' && (
                        <div className="bg-amber-50 p-4 rounded-xl border border-amber-200 space-y-3 animate-in fade-in">
                          <div className="flex justify-between items-center">
                            <label className="text-xs font-black text-amber-900 uppercase tracking-wider">Paid Amount (AED)</label>
                            <span className="text-xs font-black text-amber-700">
                              Remaining: {Math.max(0, vendorPaymentModalInvoice.vendorCost - modalVendorPaidAmount).toFixed(2)} AED
                            </span>
                          </div>
                          <input
                            type="number"
                            min="0"
                            max={vendorPaymentModalInvoice.vendorCost}
                            step="any"
                            value={modalVendorPaidAmount}
                            onChange={(e) => setModalVendorPaidAmount(parseFloat(e.target.value) || 0)}
                            className="w-full px-4 py-2.5 rounded-lg border border-amber-300 bg-white text-gray-900 font-black text-base outline-none focus:ring-2 focus:ring-amber-500"
                            placeholder="Enter amount paid"
                          />
                        </div>
                      )}

                      {modalVendorStatus !== 'UNPAID' && (
                        <>
                          <div>
                            <label className="block text-xs font-black text-gray-700 uppercase tracking-widest mb-1">Payment Date</label>
                            <input
                              type="date"
                              value={modalVendorPaymentDate}
                              onChange={(e) => setModalVendorPaymentDate(e.target.value)}
                              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-900 font-bold text-sm outline-none focus:ring-2 focus:ring-orange-500"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-black text-gray-700 uppercase tracking-widest mb-1">Payment Reference / Cheque # / Bank Ref</label>
                            <input
                              type="text"
                              value={modalVendorPaymentRef}
                              onChange={(e) => setModalVendorPaymentRef(e.target.value)}
                              placeholder="e.g. Cheque #49281, Bank Transfer Ref #92819"
                              className="w-full px-4 py-2.5 rounded-lg border border-gray-200 bg-gray-50 text-gray-900 font-bold text-sm outline-none focus:ring-2 focus:ring-orange-500"
                            />
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex gap-3 pt-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await handleUpdateVendorStatus(
                            vendorPaymentModalInvoice.id,
                            modalVendorStatus,
                            modalVendorStatus !== 'UNPAID' ? modalVendorPaymentDate : undefined,
                            modalVendorStatus !== 'UNPAID' ? modalVendorPaymentRef : undefined,
                            modalVendorStatus === 'PAID' 
                              ? vendorPaymentModalInvoice.vendorCost 
                              : (modalVendorStatus === 'PARTIAL' ? modalVendorPaidAmount : 0)
                          );
                          setVendorPaymentModalInvoice(null);
                        }}
                        className="flex-1 bg-orange-600 hover:bg-orange-700 text-white font-black py-3 rounded-xl transition-all shadow-lg text-sm"
                      >
                        Save Payment
                      </button>
                      <button
                        type="button"
                        onClick={() => setVendorPaymentModalInvoice(null)}
                        className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 font-bold py-3 rounded-xl transition-all text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        }

        return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <h2 className="text-2xl font-black text-gray-900 flex items-center gap-2">
                <Truck className="text-orange-500" />
                Vendor Management
              </h2>
              <button
                onClick={() => { setIsAddingVendor(true); setEditingVendor(null); setNewVendor({}); }}
                className="bg-orange-600 text-white px-5 sm:px-6 py-2.5 rounded-xl font-bold hover:bg-orange-700 transition-all shadow-md flex items-center gap-2 active:scale-95"
              >
                <PlusCircle size={20} /> Add New Vendor
              </button>
            </div>

            {isAddingVendor && (
              <div className="bg-white p-6 rounded-xl shadow-xl border-2 border-orange-500 animate-in fade-in slide-in-from-top-4">
                <h3 className="text-lg font-black mb-4">{editingVendor ? 'Edit Vendor Profile' : 'Add Vendor Profile'}</h3>
                <form onSubmit={handleAddVendorSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="md:col-span-2">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-1 block">Vendor Company Name</label>
                    <input
                      placeholder="e.g. DP World"
                      required
                      className="w-full px-4 py-3 border border-orange-200 bg-orange-50 text-slate-900 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 transition-all font-medium"
                      value={newVendor.name || ''}
                      onChange={e => setNewVendor({ ...newVendor, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-1 block">Contact Information</label>
                    <input
                      placeholder="e.g. +971 4 881 5555"
                      required
                      className="w-full px-4 py-3 border border-orange-200 bg-orange-50 text-slate-900 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 transition-all font-medium"
                      value={newVendor.contact || ''}
                      onChange={e => setNewVendor({ ...newVendor, contact: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-1 block">VAT or TRN Number</label>
                    <input
                      placeholder="e.g. 100456209800003"
                      className="w-full px-4 py-3 border border-orange-200 bg-orange-50 text-slate-900 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 transition-all font-medium"
                      value={newVendor.vatNumber || ''}
                      onChange={e => setNewVendor({ ...newVendor, vatNumber: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-widest mb-1 block">Business Address</label>
                    <textarea
                      placeholder="e.g. Jebel Ali Port, Dubai, UAE"
                      required
                      className="w-full px-4 py-3 border border-orange-200 bg-orange-50 text-slate-900 rounded-lg outline-none focus:ring-2 focus:ring-orange-500 transition-all font-medium h-24"
                      value={newVendor.address || ''}
                      onChange={e => setNewVendor({ ...newVendor, address: e.target.value })}
                    />
                  </div>
                  <div className="md:col-span-2 flex gap-3 pt-2">
                    <button type="submit" className="flex-1 bg-orange-600 text-white font-black py-3 rounded-lg hover:bg-orange-700 transition-colors shadow-lg">
                      {editingVendor ? 'Update Vendor' : 'Save Vendor Profile'}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setIsAddingVendor(false); setEditingVendor(null); setNewVendor({}); }}
                      className="flex-1 bg-gray-100 text-gray-800 font-bold py-3 rounded-lg hover:bg-gray-200 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* 1. Mobile Adaptive Card List View (< 768px / md:hidden) - 100% visible, zero horizontal cutoff */}
            <div className="md:hidden space-y-3">
              {filteredVendors.length === 0 ? (
                <div className="bg-white rounded-2xl p-10 text-center text-gray-400 border border-gray-100 shadow-sm">
                  <Truck size={36} className="mx-auto text-gray-300 mb-2" />
                  <p className="font-bold text-sm text-gray-700">No vendors found</p>
                  <p className="text-xs text-gray-400 mt-1">Try a different search or add a new vendor</p>
                </div>
              ) : (
                filteredVendors.map(v => {
                  const payable = invoices
                    .filter(inv => inv.vendorId === v.id)
                    .reduce((s, i) => s + (i.vendorStatus === 'PAID' ? 0 : (i.vendorStatus === 'PARTIAL' ? Math.max(0, i.vendorCost - (i.vendorPaidAmount || 0)) : i.vendorCost)), 0);

                  return (
                    <div key={v.id} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 space-y-3 hover:border-orange-200 transition-all">
                      {/* Top Row: Avatar + Name + TRN badge */}
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 bg-orange-100 text-orange-700 shadow-sm">
                            {v.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-gray-900 text-sm leading-snug break-words">{v.name}</p>
                            {v.vatNumber ? (
                              <span className="inline-block text-[10px] font-bold text-gray-600 bg-gray-100 px-2 py-0.5 rounded border border-gray-200 mt-0.5">
                                TRN: {v.vatNumber}
                              </span>
                            ) : (
                              <span className="text-[10px] text-gray-400">No TRN registered</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Contact & Address */}
                      <div className="pt-2 border-t border-gray-100 space-y-1.5 text-xs">
                        <div className="flex items-center gap-2 text-gray-700">
                          <Phone size={13} className="text-orange-500 shrink-0" />
                          <span className="font-medium truncate">{v.contact}</span>
                        </div>
                        <div className="flex items-start gap-2 text-gray-500">
                          <MapPin size={13} className="text-gray-400 shrink-0 mt-0.5" />
                          <span className="text-[11px] leading-relaxed break-words">{v.address}</span>
                        </div>
                      </div>

                      {/* Total Payable Balance */}
                      <div className="flex items-center justify-between pt-2.5 border-t border-gray-100 text-xs">
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Total Payable</span>
                        <span className={`font-black text-sm sm:text-base ${payable > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                          {payable.toFixed(2)} AED
                        </span>
                      </div>

                      {/* Action Buttons: Full-width, Touch-friendly */}
                      <div className="flex items-center gap-2 pt-2.5 border-t border-gray-100">
                        <button
                          onClick={() => openVendorStatement(v)}
                          className="flex-1 flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white py-2 px-3 rounded-xl text-xs font-bold transition-all active:scale-95 shadow-sm"
                          title="View Statement"
                        >
                          <FileText size={15} className="text-orange-400" />
                          <span>Statement</span>
                        </button>
                        <button
                          onClick={(e) => handleEditVendor(v, e)}
                          className="flex items-center justify-center gap-1 bg-blue-50 hover:bg-blue-100 text-blue-700 py-2 px-3.5 rounded-xl text-xs font-bold transition-all active:scale-95 border border-blue-200"
                          title="Edit Vendor"
                        >
                          <Edit size={14} />
                          <span>Edit</span>
                        </button>
                        <button
                          onClick={(e) => handleDeleteVendor(v.id, e)}
                          className="flex items-center justify-center gap-1 bg-red-50 hover:bg-red-100 text-red-600 py-2 px-3 rounded-xl text-xs font-bold transition-all active:scale-95 border border-red-200"
                          title="Delete Vendor"
                        >
                          <X size={14} />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* 2. Tablet & Desktop Table View (hidden on mobile, visible on md and up) */}
            <div className="hidden md:block bg-white rounded-xl shadow-sm border border-gray-100">
              <div className="table-responsive-wrapper rounded-xl">
                <table className="w-full text-left min-w-[700px]">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    <th className="px-5 lg:px-6 py-4 text-xs font-black text-gray-500 uppercase tracking-widest">Vendor Name</th>
                    <th className="px-5 lg:px-6 py-4 text-xs font-black text-gray-500 uppercase tracking-widest">Contact</th>
                    <th className="px-5 lg:px-6 py-4 text-xs font-black text-gray-500 uppercase tracking-widest">Address</th>
                    <th className="px-5 lg:px-6 py-4 text-xs font-black text-gray-500 uppercase tracking-widest">VAT/TRN</th>
                    <th className="px-5 lg:px-6 py-4 text-xs font-black text-gray-500 uppercase tracking-widest text-right">Total Payable</th>
                    <th className="px-5 lg:px-6 py-4 text-xs font-black text-gray-500 uppercase tracking-widest text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredVendors.map(v => {
                    const payable = invoices.filter(inv => inv.vendorId === v.id).reduce((s, i) => s + (i.vendorStatus === 'PAID' ? 0 : (i.vendorStatus === 'PARTIAL' ? Math.max(0, i.vendorCost - (i.vendorPaidAmount || 0)) : i.vendorCost)), 0);
                    return (
                      <tr key={v.id} className="group hover:bg-amber-50/30 transition-colors">
                        <td className="px-5 lg:px-6 py-4 font-bold">{v.name}</td>
                        <td className="px-5 lg:px-6 py-4 text-gray-600">{v.contact}</td>
                        <td className="px-5 lg:px-6 py-4 text-xs text-gray-500">{v.address}</td>
                        <td className="px-5 lg:px-6 py-4 text-xs font-bold text-gray-700">{v.vatNumber || '-'}</td>
                        <td className="px-5 lg:px-6 py-4 text-right font-black text-red-600">{payable.toFixed(2)} AED</td>
                        <td className="px-5 lg:px-6 py-4 text-right">
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => openVendorStatement(v)}
                              className="bg-slate-100 p-2 rounded-lg text-slate-600 hover:bg-orange-600 hover:text-white transition-all shadow-sm"
                              title="View Statement"
                            >
                              <FileText size={18} />
                            </button>
                            <button
                              onClick={(e) => handleEditVendor(v, e)}
                              className="bg-blue-50 p-2 rounded-lg text-blue-600 hover:bg-blue-600 hover:text-white transition-all shadow-sm"
                              title="Edit Vendor"
                            >
                              <Edit size={18} />
                            </button>
                            <button
                              onClick={(e) => handleDeleteVendor(v.id, e)}
                              className="bg-red-50 p-2 rounded-lg text-red-600 hover:bg-red-600 hover:text-white transition-all shadow-sm"
                              title="Delete Vendor"
                            >
                              <X size={18} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              </div>
            </div>
          </div>
        );
      case 'adjustments':
        return (
          <AdjustmentsManagement
            invoices={invoices}
            customers={customers}
            adjustmentNotes={adjustmentNotes}
            onAddNote={handleAddAdjustmentNote}
            onDeleteNote={handleDeleteAdjustmentNote}
            currentUser={currentUser}
            searchQuery={searchQuery}
            preSelectedInvoice={preSelectedInvoice}
            preSelectedType={preSelectedType}
            companyInfo={companyInfo}
            onClearPreSelections={() => {
              setPreSelectedInvoice(null);
              setPreSelectedType(null);
            }}
          />
        );
      case 'expenses':
        return (
          <CompanyExpenses
            expenses={expenses}
            onAdd={handleAddExpense}
            onUpdate={handleUpdateExpense}
            onDelete={handleDeleteExpense}
            currentUser={currentUser}
            searchQuery={searchQuery}
          />
        );
      case 'settings':
        return (
          <Settings
            companyInfo={companyInfo}
            onUpdate={handleUpdateCompanyInfo}
            invoices={invoices}
            customers={customers}
            vendors={vendors}
            users={users}
            expenses={expenses}
            adjustmentNotes={adjustmentNotes}
            quotations={quotations}
            monthlyClosings={monthlyClosings}
            onAddUser={handleAddUser}
            onDeleteUser={handleDeleteUser}
            onUpdateUser={handleUpdateUser}
            currentUser={currentUser}
            onDataRestored={handleDataRestored}
          />
        );
      default:
        return (
          <Dashboard 
            invoices={invoices} 
            expenses={expenses} 
            adjustmentNotes={adjustmentNotes} 
            users={users} 
            customers={customers} 
            vendors={vendors} 
            onInvoiceClick={(inv) => {
              setSelectedInvoice(inv);
              setActiveTab('view-invoice');
            }}
          />
        );
    }
  };

  if (isAppLoading && !currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="animate-spin text-orange-600" size={48} />
      </div>
    );
  }

  if (!currentUser) {
    return <Login onLogin={handleLogin} error={authError} companyName={companyInfo.name} logoUrl={companyInfo?.logoUrl} />;
  }

  return (
    <div className="min-h-screen min-h-[100dvh] w-full flex flex-col flex-1">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        currentUser={currentUser}
        isMobileOrShort={isMobileOrShort}
        onLogout={handleLogout}
        newEnquiriesCount={enquiries.filter((e) => e.status === 'NEW').length}
      />

      <main className={`min-h-screen min-h-[100dvh] w-full flex flex-col flex-1 relative overflow-x-hidden transition-[padding] duration-300 ease-out ${(!isMobileOrShort && isSidebarOpen) ? 'xl:pl-72' : 'pl-0'} ${activeTab === 'view-invoice' ? 'bg-white text-gray-900' : 'crm-black-orange-bg text-white'}`}>
        {/* Oversized Blurred Orange Gradient Circles & Soft Glowing Ambient Light Effects Behind Glass Panels */}
        <div className={`fixed inset-0 pointer-events-none z-0 overflow-hidden select-none no-print transition-[padding] duration-300 ease-out ${(!isMobileOrShort && isSidebarOpen) ? 'xl:pl-72' : 'pl-0'}`}>
          {/* Orb 1: Warm Orange & Amber Ambient Halo (Top Left) */}
          <div className="absolute -top-32 -left-20 w-[620px] h-[620px] sm:w-[780px] sm:h-[780px] rounded-full bg-gradient-to-br from-orange-500/22 via-amber-500/14 to-transparent blur-[140px] transform -translate-x-1/4" />

          {/* Orb 2: Peach & Golden Radiant Accent (Top Right) */}
          <div className="absolute top-4 -right-24 w-[540px] h-[540px] sm:w-[680px] sm:h-[680px] rounded-full bg-gradient-to-bl from-amber-400/18 via-orange-400/12 to-rose-400/8 blur-[150px]" />

          {/* Orb 3: Central Soft Amber Depth Ambient Light Effect */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] sm:w-[680px] sm:h-[680px] rounded-full bg-gradient-to-r from-orange-400/10 via-amber-400/8 to-transparent blur-[150px]" />

          {/* Orb 4: Slate Charcoal & Warm Golden Lower Depth Ambient Light */}
          <div className="absolute -bottom-36 left-1/4 w-[600px] h-[600px] sm:w-[750px] sm:h-[750px] rounded-full bg-gradient-to-tr from-orange-600/14 via-amber-500/10 to-slate-900/50 blur-[160px]" />

          {/* Ambient Company Brand Logo Blurred Behind Glassmorphism */}
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-[450px] h-[450px] sm:w-[680px] sm:h-[680px] opacity-15 blur-[24px] sm:blur-[32px] transform -rotate-12 scale-110">
              <Logo src={companyInfo?.logoUrl} className="w-full h-full object-contain filter drop-shadow-[0_0_80px_rgba(249,115,22,0.5)]" />
            </div>
          </div>
        </div>

        <header className={`h-14 sm:h-16 ${activeTab === 'view-invoice' ? 'bg-white border-b border-gray-200 text-gray-900' : 'glass-ultra border-b border-white/15 text-white shadow-xl shadow-black/50'} flex items-center justify-between px-2.5 sm:px-6 sticky top-0 z-20 no-print transition-colors pt-[env(safe-area-inset-top)]`}>
          <div className="flex items-center gap-2 sm:gap-3 shrink min-w-0">
            {/* Sidebar Toggle / Close Icon Button on Top Bar (Shows X when open, Menu when closed) */}
            <button
              type="button"
              onClick={() => setIsSidebarOpen(prev => !prev)}
              className={`p-2 sm:p-2.5 ${
                activeTab === 'view-invoice' 
                  ? 'text-gray-700 hover:bg-gray-100 hover:text-orange-600 border border-gray-200 shadow-sm' 
                  : 'text-zinc-200 hover:text-white hover:bg-white/10 hover:border-orange-500/40 border border-white/10'
              } rounded-xl card-3d active:scale-90 flex items-center justify-center transition-all shrink-0 min-w-[38px] min-h-[38px] sm:min-w-[42px] sm:min-h-[42px] cursor-pointer`}
              aria-label={isSidebarOpen ? "Close navigation menu" : "Open navigation menu"}
              title={isSidebarOpen ? "Close menu (X)" : "Open menu"}
            >
              {isSidebarOpen ? (
                <X size={20} className="text-orange-400 transition-transform hover:rotate-90 duration-150" />
              ) : (
                <Menu size={20} className="text-orange-400 transition-transform group-hover:scale-110 duration-150" />
              )}
            </button>

            {/* Compact Brand Logo & Title on Top Bar (Visible when sidebar is minimized / on mobile & short screens) */}
            <div 
              onClick={() => { setActiveTab('dashboard'); if (isMobileOrShort) setIsSidebarOpen(false); }}
              className={`flex items-center gap-1.5 sm:gap-2 cursor-pointer select-none group shrink-0 ${(!isMobileOrShort && isSidebarOpen) ? 'hidden' : 'flex'}`}
              title="Carryint CRM - Go to Operations Dashboard"
            >
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-orange-500 via-orange-600 to-amber-400 flex items-center justify-center font-black text-xs sm:text-sm text-black shadow-md shadow-orange-500/30 group-hover:scale-105 transition-transform shrink-0 card-3d">
                C
              </div>
              <div className="hidden xs:block sm:block leading-tight truncate">
                <div className="flex items-center gap-1">
                  <span className={`font-black text-xs sm:text-sm tracking-tight ${activeTab === 'view-invoice' ? 'text-gray-900' : 'text-white'} block leading-tight truncate`}>
                    Carryint
                  </span>
                  <span className="text-[9px] sm:text-[10px] text-orange-400 font-black uppercase tracking-wider block">
                    CRM
                  </span>
                </div>
              </div>
            </div>

            {/* Active Tab Badge (Context indicator on mobile & short screens) */}
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/10 text-xs font-semibold text-zinc-300 capitalize shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse"></span>
              <span className="truncate max-w-[130px]">{activeTab.replace(/-/g, ' ')}</span>
            </div>

            {/* Search Input Box */}
            <div className="relative w-28 xs:w-36 sm:w-56 md:w-64 lg:w-72 transition-all">
              <Search className={`absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 ${activeTab === 'view-invoice' ? 'text-gray-400' : 'text-zinc-400'}`} size={14} />
              <input
                placeholder={`Search ${activeTab.replace(/-/g, ' ')}...`}
                className={`w-full ${activeTab === 'view-invoice' ? 'bg-gray-50 border-gray-100 text-gray-900' : 'glass-pill text-white placeholder-zinc-400 focus:border-orange-400/80 focus:shadow-[0_0_15px_rgba(234,88,12,0.35)] shadow-inner'} rounded-xl pl-8 sm:pl-9 pr-2.5 sm:pr-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-orange-500 transition-all font-medium`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 lg:gap-4 shrink-0">
            {/* Notification Bell */}
            <div 
              className={`relative cursor-pointer ${activeTab === 'view-invoice' ? 'text-gray-500 hover:text-orange-600 hover:bg-gray-100' : 'text-zinc-300 hover:text-orange-400 hover:bg-white/10'} p-1.5 sm:p-2 rounded-xl card-3d active:scale-95 transition-all`}
              title="Notifications"
            >
              <Bell size={18} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-orange-500 rounded-full border-2 border-white shadow-sm"></span>
            </div>

            {/* User Profile & Logout */}
            <div className={`flex items-center gap-2 sm:gap-2.5 ${activeTab === 'dashboard' || activeTab === 'monthly-closing' ? 'border-white/10' : 'border-gray-200'}`}>
              <div className="text-right hidden sm:block">
                <div className="flex items-center justify-end gap-1.5">
                  <p className={`text-xs font-bold ${activeTab === 'view-invoice' ? 'text-gray-900' : 'text-white'} leading-none`}>{currentUser.name}</p>
                  <span className={`text-[8.5px] font-black uppercase px-1.5 py-0.5 rounded-full border ${
                    currentUser.role === 'ADMIN' ? 'bg-purple-100 text-purple-800 border-purple-200' :
                    currentUser.role === 'MANAGER' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                    currentUser.role === 'ACCOUNTANT' ? 'bg-amber-100 text-amber-800 border-amber-200' :
                    'bg-emerald-100 text-emerald-800 border-emerald-200'
                  }`}>
                    {currentUser.role}
                  </span>
                </div>
                <p className="text-[9px] text-orange-500 font-bold mt-0.5 uppercase tracking-wider">{companyInfo.name}</p>
              </div>

              {/* Logout Button */}
              <button
                onClick={handleLogout}
                className={`p-1.5 sm:p-2 ${activeTab === 'view-invoice' ? 'text-gray-400 hover:text-red-600 hover:bg-gray-100' : 'text-zinc-400 hover:text-rose-400 hover:bg-white/10'} rounded-xl transition-colors card-3d active:scale-95`}
                title="Logout"
                aria-label="Logout"
              >
                <LogOut size={18} />
              </button>

              {/* User Avatar */}
              <div className="relative">
                <UserCircle size={28} className={activeTab === 'view-invoice' ? 'text-gray-400' : 'text-zinc-400'} />
                <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-500 border border-black sm:hidden" title="Online"></span>
              </div>
            </div>
          </div>
        </header>

        {/* Monthly Sales Closing Notification Banner */}
        <MonthlySalesClosingBanner
          closings={monthlyClosings}
          onOpenClosingModal={(m) => {
            setClosingModalTargetMonth(m);
            setIsClosingModalOpen(true);
          }}
          onNavigate={setActiveTab}
        />

        <div className="p-3 sm:p-4 lg:p-6 pb-24 md:pb-6 max-w-full relative z-10 min-w-0 flex-1 w-full">
          {renderContent()}
        </div>
      </main>

      {/* Mobile Bottom Navigation Bar (< 768px / md:hidden) */}
      <nav 
        aria-label="Mobile Navigation Bar"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 glass-ultra border-t border-white/15 shadow-[0_-8px_30px_rgba(0,0,0,0.6)] backdrop-blur-2xl pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 px-3 no-print select-none"
      >
        <div className="flex items-center justify-around max-w-md mx-auto">
          {/* 1. Dashboard */}
          <button
            onClick={() => { setActiveTab('dashboard'); setIsSidebarOpen(false); }}
            className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all active:scale-95 touch-manipulation ${
              activeTab === 'dashboard'
                ? 'text-orange-400 font-black'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <div className={`p-1 rounded-lg ${activeTab === 'dashboard' ? 'bg-orange-500/20 shadow-sm' : ''}`}>
              <LayoutDashboard size={19} />
            </div>
            <span className="text-[10px] tracking-tight mt-0.5">Dashboard</span>
          </button>

          {/* 2. Invoices */}
          <button
            onClick={() => { setActiveTab('invoices'); setIsSidebarOpen(false); }}
            className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all active:scale-95 touch-manipulation ${
              activeTab === 'invoices'
                ? 'text-orange-400 font-black'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <div className={`p-1 rounded-lg ${activeTab === 'invoices' ? 'bg-orange-500/20 shadow-sm' : ''}`}>
              <Receipt size={19} />
            </div>
            <span className="text-[10px] tracking-tight mt-0.5">Invoices</span>
          </button>

          {/* 3. Create (Raised Floating Action Button) */}
          <button
            onClick={() => { setActiveTab('create-invoice'); setIsSidebarOpen(false); }}
            className="flex flex-col items-center justify-center -mt-5 transition-all active:scale-90 group touch-manipulation"
            title="Create Invoice"
          >
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-orange-600 via-orange-500 to-amber-400 text-black flex items-center justify-center shadow-lg shadow-orange-500/50 border-2 border-black/40 group-hover:scale-105 transition-transform">
              <PlusCircle size={26} strokeWidth={2.5} />
            </div>
            <span className="text-[10px] font-bold text-orange-400 tracking-tight mt-0.5">Create</span>
          </button>

          {/* 4. Tracking */}
          <button
            onClick={() => { setActiveTab('tracking'); setIsSidebarOpen(false); }}
            className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all active:scale-95 touch-manipulation ${
              activeTab === 'tracking'
                ? 'text-orange-400 font-black'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <div className={`p-1 rounded-lg ${activeTab === 'tracking' ? 'bg-orange-500/20 shadow-sm' : ''}`}>
              <Truck size={19} />
            </div>
            <span className="text-[10px] tracking-tight mt-0.5">Tracking</span>
          </button>

          {/* 5. Full Menu Drawer Toggle */}
          <button
            onClick={() => setIsSidebarOpen(prev => !prev)}
            className={`flex flex-col items-center justify-center py-1 px-2.5 rounded-xl transition-all active:scale-95 touch-manipulation ${
              isSidebarOpen
                ? 'text-orange-400 font-black'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <div className={`p-1 rounded-lg ${isSidebarOpen ? 'bg-orange-500/20 shadow-sm' : ''}`}>
              <Menu size={19} />
            </div>
            <span className="text-[10px] tracking-tight mt-0.5">Menu</span>
          </button>
        </div>
      </nav>

      {/* Quick Carrier & AWB Assignment Modal */}
      {carrierModalInvoice && (
        <CarrierAwbModal
          invoice={carrierModalInvoice}
          currentUser={currentUser}
          onClose={() => setCarrierModalInvoice(null)}
          onSave={handleQuickUpdateCarrier}
        />
      )}

      {/* Monthly Sales Closing & Finalization Modal */}
      {currentUser && (
        <MonthlySalesClosingModal
          isOpen={isClosingModalOpen}
          onClose={() => {
            setIsClosingModalOpen(false);
            setClosingModalEditMode(false);
          }}
          invoices={invoices}
          expenses={expenses}
          adjustmentNotes={adjustmentNotes}
          closings={monthlyClosings}
          currentUser={currentUser}
          defaultMonth={closingModalTargetMonth}
          initialEditMode={closingModalEditMode}
          companyInfo={companyInfo}
          onClosingsUpdated={(updated) => {
            setMonthlyClosings(updated);
          }}
        />
      )}
    </div>
  );
};

export default App;
