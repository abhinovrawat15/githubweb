/**
 * FoodShare Connect - Frontend Logic
 */

// Utility: Haversine distance in km
function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Radius of the earth in km
    const dLat = (lat2 - lat1) * Math.PI / 180;  
    const dLon = (lon2 - lon1) * Math.PI / 180; 
    const a = 
      0.5 - Math.cos(dLat)/2 + 
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
      (1 - Math.cos(dLon))/2;
    return R * 2 * Math.asin(Math.sqrt(a));
}


const app = {
    mapInstance: null,
    adminMapInstance: null,
    markers: [],
    adminMarkers: [],
    
    state: {
        currentUser: null, // User/NGO object
        currentRole: null, // "ngo" or "donor"
        isAdminValid: false,
        db: {
            ngos: [],
            donors: [],
            alerts: [],
            stats: { foodSaved: '1,204 KGs' }
        }
    },

    init: function() {
        console.log("App initialized");
        this.initMockDB();
        // Check session
        const storedUser = sessionStorage.getItem('foodshare_user');
        const storedRole = sessionStorage.getItem('foodshare_role');
        if (storedUser && storedRole) {
            this.state.currentUser = JSON.parse(storedUser);
            this.state.currentRole = storedRole;
            this.updateNavForUser();
        }
        
        // Setup initial view
        this.navigate(window.location.hash.replace('#', '') || 'home');
        
        window.addEventListener('hashchange', () => {
            const view = window.location.hash.replace('#', '') || 'home';
            this.renderView(view);
        });
    },

    initMockDB: function() {
        // Load from local storage or set defaults
        const storedNgos = localStorage.getItem('foodshare_ngos');
        const storedAlerts = localStorage.getItem('foodshare_alerts');

        if (storedNgos) {
            this.state.db.ngos = JSON.parse(storedNgos);
        } else {
            // Seed 1 NGO
            this.state.db.ngos = [
                {
                    id: 'ngo_1',
                    name: 'Hope Foundation',
                    email: 'demo@hope.org', // Use this to test login
                    password: 'password123',
                    phone: '123-456-7890',
                    location: { address: 'City Center', lat: 40.7128, lng: -74.0060 }, // NYC approx
                    status: true
                }
            ];
            this.saveDB('ngos');
        }

        const storedDonors = localStorage.getItem('foodshare_donors');
        if (storedDonors) {
            this.state.db.donors = JSON.parse(storedDonors);
        } else {
            this.state.db.donors = [
                {
                    id: 'donor_1',
                    name: 'Demo Donor',
                    email: 'donor@gmail.com',
                    password: 'password123',
                    phone: '123-456-7890'
                }
            ];
            this.saveDB('donors');
        }

        if (storedAlerts) {
            this.state.db.alerts = JSON.parse(storedAlerts);
        } else {
            // Seed an alert near NY
            this.state.db.alerts = [
                {
                    id: 'alert_1',
                    donorId: 'donor_1',
                    itemName: '20kg Fresh Bread',
                    quantity: '20kg',
                    expiryTime: new Date(Date.now() + 86400000).toISOString(),
                    pickupAddress: 'Downtown Bakery, NYC',
                    contact: { email: 'donor@gmail.com', phone1: '987-654-3210', phone2: '' },
                    location: { lat: 40.7150, lng: -74.0100 },
                    status: 'Available',
                    claimedBy: null
                }
            ];
            this.saveDB('alerts');
        }

        const storedStats = localStorage.getItem('foodshare_stats');
        if (storedStats) {
            this.state.db.stats = JSON.parse(storedStats);
        }

        // Render Initial Hero Stat
        const heroStatObj = document.getElementById('hero-food-saved');
        if(heroStatObj) { heroStatObj.innerText = this.state.db.stats.foodSaved; }
    },

    saveDB: function(collection) {
        localStorage.setItem(`foodshare_${collection}`, JSON.stringify(this.state.db[collection]));
    },

    navigate: function(viewId) {
        window.location.hash = viewId;
    },

    updateNavForUser: function() {
        const ngoBtn = document.getElementById('nav-login-btn');
        const donorBtn = document.getElementById('nav-donor-btn');
        
        // Reset Texts
        ngoBtn.textContent = 'NGO Portal';
        ngoBtn.onclick = () => this.navigate('ngo-login');
        
        donorBtn.textContent = 'Donor Portal';
        donorBtn.onclick = () => this.navigate('donor-dashboard'); // Will proxy to login if not logged in

        if (this.state.currentUser && this.state.currentRole === 'ngo') {
            ngoBtn.textContent = 'NGO Dashboard';
            ngoBtn.onclick = () => this.navigate('ngo-dashboard');
        } else if (this.state.currentUser && this.state.currentRole === 'donor') {
            donorBtn.textContent = 'Donor Dashboard';
            donorBtn.onclick = () => this.navigate('donor-dashboard');
        }
    },

    renderView: function(viewId) {
        // Automatically sweep and remove any expired food alerts
        // This fires safely right before loading any page view
        this.sweepExpiredFood();

        // Protect NGO Dashboard
        if (viewId === 'ngo-dashboard' && this.state.currentRole !== 'ngo') {
            this.showToast('Please login as NGO first', 'error');
            this.navigate('ngo-login');
            return;
        }

        // Protect Profile
        if (viewId === 'profile' && !this.state.currentUser) {
            this.showToast('Please login to view profile settings', 'error');
            this.navigate('home');
            return;
        }

        // Protect Donor Dashboard & Report form
        if ((viewId === 'donor-dashboard' || viewId === 'report') && this.state.currentRole !== 'donor') {
            this.showToast('Please login as a Donor first to report food', 'info');
            this.navigate('donor-login');
            return;
        }

        // Protect Admin route
        if (viewId === 'admin' && !this.state.isAdminValid) {
            this.showToast('Please authenticate first', 'error');
            this.navigate('admin-login');
            return;
        }

        // Hide all views
        document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
        
        // Show target view
        const targetEl = document.getElementById(`view-${viewId}`);
        if(targetEl) {
            targetEl.classList.add('active');
        } else {
            this.navigate('home');
            return;
        }

        // View specific initializations
        if (viewId === 'report') this.initReportView();
        if (viewId === 'ngo-login') this.initLoginView();
        if (viewId === 'ngo-register') this.initRegisterView();
        if (viewId === 'ngo-dashboard') this.initDashboardView();
        if (viewId === 'admin-login') this.initAdminLoginView();
        if (viewId === 'admin') this.initAdminView();
        if (viewId === 'available-ngos') this.initAvailableNgosView();
        
        if (viewId === 'donor-login') this.initDonorLoginView();
        if (viewId === 'donor-register') this.initDonorRegisterView();
        if (viewId === 'donor-dashboard') this.initDonorDashboardView();

        if (viewId === 'profile') this.initProfileView();
    },

    showToast: function(message, type = 'info') {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        
        container.appendChild(toast);
        setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    },

    sweepExpiredFood: function() {
        let changed = false;
        const now = Date.now();
        
        this.state.db.alerts.forEach(alert => {
            if (alert.status === 'Available') {
                const expTime = new Date(alert.expiryTime).getTime();
                if (expTime < now) {
                    alert.status = 'Expired';
                    changed = true;
                    
                    if (this.state.currentRole === 'donor' && this.state.currentUser && this.state.currentUser.id === alert.donorId) {
                        // User is online, toast them
                        setTimeout(() => this.showToast(`Notice: Your listing '${alert.itemName}' expired and was removed.`, 'warning'), 1000);
                    } else {
                        // Backend automated mock email
                        console.log(`[EMAIL SEND] To: Donor (${alert.donorId}) => Your surplus '${alert.itemName}' expired before being claimed.`);
                    }
                }
            }
        });
        
        if (changed) this.saveDB('alerts');
    },
    
    // Stubs for functionality
    initReportView: function() {
        // Clear form when enter
        document.getElementById('report-form').reset();
        document.getElementById('gps-coords').value = '';
    },

    initRegisterView: function() {
        document.getElementById('register-form').reset();
        document.getElementById('reg-gps-coords').value = '';
    },
    
    requestLocation: function(context) {
        // Context is either 'report' or 'reg'
        // This allows reusing the same function for both forms
        const isReg = context === 'reg';
        const prefix = isReg ? 'reg-' : '';
        
        // Find whichever button was clicked
        const activeSection = document.getElementById(isReg ? 'view-ngo-register' : 'view-report');
        const btn = activeSection.querySelector('.form-loc-btn');
        
        const orgText = btn.innerHTML;
        btn.innerHTML = 'Getting...';
        
        const successCb = (lat, lng) => {
            document.getElementById(prefix + 'gps-coords').value = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
            document.getElementById(prefix + 'gps-lat').value = lat;
            document.getElementById(prefix + 'gps-lng').value = lng;
            app.showToast('Location captured successfully!', 'success');
            btn.innerHTML = '<i class="ph ph-check"></i> Captured';
            btn.classList.add('btn-success');
            setTimeout(() => btn.innerHTML = orgText, 2000);
        };
        
        const fallbackAPI = () => {
             // Fallback to IP Geolocation if browser GPS blocked (e.g. file:// protocol)
             app.showToast('GPS blocked or timeouts. Falling back to IP-based location...', 'info');
             fetch('https://ipapi.co/json/')
                .then(res => res.json())
                .then(data => {
                    if(data.latitude && data.longitude) {
                        successCb(data.latitude, data.longitude);
                    } else {
                        // Failed to get valid data, use mock
                        throw new Error("Invalid IP geo data");
                    }
                })
                .catch(err => {
                    // 2nd API fallback
                    fetch('https://ipinfo.io/json')
                        .then(r => r.json())
                        .then(d => {
                            if(d.loc) {
                                const [lat, lng] = d.loc.split(',');
                                successCb(parseFloat(lat), parseFloat(lng));
                            } else {
                                throw new Error("Invalid loc data");
                            }
                        })
                        .catch(e => {
                            // Ultimate Fallback - Dummy New York Location for Demo
                            app.showToast('Network APIs blocked (likely due to opening a local file). Using mock location for demo.', 'warning');
                            successCb(40.7128, -74.0060); // NY Coordinates
                        });
                });
        };

        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    successCb(position.coords.latitude, position.coords.longitude);
                },
                (error) => {
                    fallbackAPI();
                },
                { timeout: 5000 } // Don't wait forever, fallback quickly
            );
        } else {
            fallbackAPI();
        }
    },

    submitReport: function(e) {
        e.preventDefault();
        const itemName = document.getElementById('item-name').value;
        const quantity = document.getElementById('quantity').value;
        const expiryTime = document.getElementById('expiry-time').value;
        const pickupAddress = document.getElementById('pickup-address').value;
        const lat = parseFloat(document.getElementById('gps-lat').value);
        const lng = parseFloat(document.getElementById('gps-lng').value);

        if (!lat || !lng) {
            this.showToast('Please provide your GPS location.', 'error');
            return;
        }

        const newAlert = {
            id: 'alert_' + Date.now(),
            donorId: this.state.currentUser.id,
            itemName,
            quantity,
            expiryTime: new Date(expiryTime).toISOString(),
            pickupAddress,
            contact: { 
                email: this.state.currentUser.email, 
                phone1: this.state.currentUser.phone || '(No Phone Provided)', 
                phone2: '' 
            },
            location: { lat, lng },
            status: 'Available',
            claimedBy: null
        };

        this.state.db.alerts.unshift(newAlert);
        this.saveDB('alerts');
        
        this.showToast('Food Alert reported successfully. Thank you for sharing!', 'success');
        this.navigate('home');
    },

    handleLogin: function(e) {
        e.preventDefault();
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        
        const ngo = this.state.db.ngos.find(n => n.email.toLowerCase() === email.toLowerCase());
        
        if (ngo && ngo.password === password) {
            this.state.currentUser = ngo;
            this.state.currentRole = 'ngo';
            sessionStorage.setItem('foodshare_user', JSON.stringify(ngo));
            sessionStorage.setItem('foodshare_role', 'ngo');
            this.updateNavForUser();
            this.showToast('Login successful. Welcome back!', 'success');
            document.getElementById('login-form').reset();
            this.navigate('ngo-dashboard');
        } else if (ngo) {
            this.showToast('Incorrect Password. Please try again.', 'error');
        } else {
            this.showToast('Email not registered. Please contact support.', 'error');
        }
    },

    handleRegister: function(e) {
        e.preventDefault();
        const name = document.getElementById('reg-name').value;
        const email = document.getElementById('reg-email').value;
        const password = document.getElementById('reg-password').value;
        const phone = document.getElementById('reg-phone').value;
        const lat = parseFloat(document.getElementById('reg-gps-lat').value);
        const lng = parseFloat(document.getElementById('reg-gps-lng').value);
        
        if (!lat || !lng) {
            this.showToast('Please provide your GPS location.', 'error');
            return;
        }
        
        // Check if email already exists
        if (this.state.db.ngos.some(n => n.email.toLowerCase() === email.toLowerCase())) {
            this.showToast('Email already registered! Please login.', 'error');
            return;
        }
        
        const newNgo = {
            id: 'ngo_' + Date.now(),
            name,
            email,
            password,
            phone,
            location: { address: 'Verified Address (HQ)', lat, lng },
            status: true // Auto verify for demo
        };
        
        this.state.db.ngos.push(newNgo);
        this.saveDB('ngos');
        
        // Auto login
        this.state.currentUser = newNgo;
        this.state.currentRole = 'ngo';
        sessionStorage.setItem('foodshare_user', JSON.stringify(newNgo));
        sessionStorage.setItem('foodshare_role', 'ngo');
        this.updateNavForUser();
        this.showToast('Registration successful! Welcome to the portal.', 'success');
        this.navigate('ngo-dashboard');
    },

    handleDonorLogin: function(e) {
        e.preventDefault();
        const email = document.getElementById('donor-login-email').value.trim();
        const password = document.getElementById('donor-login-password').value;
        const donor = this.state.db.donors.find(d => d.email.toLowerCase() === email.toLowerCase());
        
        if (donor && donor.password === password) {
            this.state.currentUser = donor;
            this.state.currentRole = 'donor';
            sessionStorage.setItem('foodshare_user', JSON.stringify(donor));
            sessionStorage.setItem('foodshare_role', 'donor');
            this.updateNavForUser();
            this.showToast('Login successful. Welcome back!', 'success');
            document.getElementById('donor-login-form').reset();
            this.navigate('donor-dashboard');
        } else if (donor) {
            this.showToast('Incorrect Password. Please try again.', 'error');
        } else {
            this.showToast('Email not registered. Please register first.', 'error');
        }
    },

    handleDonorRegister: function(e) {
        e.preventDefault();
        const name = document.getElementById('donor-reg-name').value;
        const email = document.getElementById('donor-reg-email').value;
        const password = document.getElementById('donor-reg-password').value;
        const phone = document.getElementById('donor-reg-phone').value;
        
        if (this.state.db.donors.some(d => d.email.toLowerCase() === email.toLowerCase())) {
            this.showToast('Email already registered! Please login.', 'error');
            return;
        }
        
        const newDonor = { id: 'donor_' + Date.now(), name, email, password, phone };
        this.state.db.donors.push(newDonor);
        this.saveDB('donors');
        
        this.state.currentUser = newDonor;
        this.state.currentRole = 'donor';
        sessionStorage.setItem('foodshare_user', JSON.stringify(newDonor));
        sessionStorage.setItem('foodshare_role', 'donor');
        this.updateNavForUser();
        this.showToast('Donor Account created! You can now report surplus.', 'success');
        this.navigate('donor-dashboard');
    },

    handleLogout: function() {
        this.state.currentUser = null;
        this.state.currentRole = null;
        sessionStorage.removeItem('foodshare_user');
        sessionStorage.removeItem('foodshare_role');
        this.updateNavForUser();
        this.showToast('Logged out successfully');
        this.navigate('home');
    },

    initProfileView: function() {
        const u = this.state.currentUser;
        if (!u) return;
        document.getElementById('profile-name').value = u.name;
        document.getElementById('profile-email').value = u.email;
        document.getElementById('profile-phone').value = u.phone || '';
        document.getElementById('profile-password').value = u.password || '';
    },

    handleProfileUpdate: function(e) {
        e.preventDefault();
        const role = this.state.currentRole;
        const u = this.state.currentUser;
        
        u.name = document.getElementById('profile-name').value;
        u.email = document.getElementById('profile-email').value;
        u.phone = document.getElementById('profile-phone').value;
        u.password = document.getElementById('profile-password').value;
        
        if (role === 'ngo') {
            const idx = this.state.db.ngos.findIndex(x => x.id === u.id);
            if (idx > -1) this.state.db.ngos[idx] = u;
            this.saveDB('ngos');
            this.showToast('NGO Profile updated successfully.', 'success');
            this.navigate('ngo-dashboard');
        } else if (role === 'donor') {
            const idx = this.state.db.donors.findIndex(x => x.id === u.id);
            if (idx > -1) this.state.db.donors[idx] = u;
            this.saveDB('donors');
            this.showToast('Donor Profile updated successfully.', 'success');
            this.navigate('donor-dashboard');
        }
        
        sessionStorage.setItem('foodshare_user', JSON.stringify(u));
    },

    initLoginView: function() {
        if (this.state.currentRole === 'ngo') this.navigate('ngo-dashboard');
    },
    
    initDonorLoginView: function() {
        if (this.state.currentRole === 'donor') this.navigate('donor-dashboard');
    },
    
    initDonorRegisterView: function() {
        document.getElementById('donor-register-form').reset();
    },

    initDonorDashboardView: function() {
        const container = document.getElementById('donor-alerts-container');
        const userAlerts = this.state.db.alerts.filter(a => a.donorId === this.state.currentUser.id);
        
        if (userAlerts.length === 0) {
            container.innerHTML = '<p style="color:var(--text-muted); padding: 1rem;">You haven\'t reported any surplus food yet.</p>';
            return;
        }

        container.innerHTML = userAlerts.map(alert => {
            const expTime = new Date(alert.expiryTime).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
            
            let statusColor = 'var(--text-muted)';
            if (alert.status === 'Available') statusColor = 'var(--primary)';
            if (alert.status === 'Expired') statusColor = '#ef4444'; // Red
            
            let claimedInfo = '';
            if (alert.status === 'Claimed' && alert.claimedBy) {
                const ngo = this.state.db.ngos.find(n => n.id === alert.claimedBy);
                if (ngo) {
                    claimedInfo = `
                        <div style="margin-top: 1rem; padding: 0.75rem; background: hsl(142 71% 95%); border: 1px solid var(--primary-light); border-radius: 8px;">
                            <p style="margin-bottom:0; font-size:0.875rem; color:var(--text-main); font-weight:600;">
                                <i class="ph-fill ph-check-circle" style="color:var(--primary);"></i> Claimed by: ${ngo.name}
                            </p>
                            <p style="margin-bottom:0; font-size:0.75rem; color:var(--text-muted); margin-top:2px;">Contact: ${ngo.phone}</p>
                        </div>
                    `;
                }
            }
            
            return `
                <div class="glass-card" style="padding: 1.5rem;">
                    <span style="background: ${statusColor}; color: white; padding: 2px 8px; border-radius: 99px; font-size: 0.75rem; margin-bottom: 0.5rem; display: inline-block;">
                        ${alert.status}
                    </span>
                    <h4 style="margin-bottom: 0.25rem;">${alert.itemName}</h4>
                    <p style="margin-bottom: 0.5rem; font-size: 0.875rem;">Qty: ${alert.quantity} | Expires: ${expTime}</p>
                    <p style="margin-bottom: 0; font-size: 0.875rem; color: var(--text-muted);">
                        ${alert.pickupAddress}
                    </p>
                    ${claimedInfo}
                </div>
            `;
        }).join('');
    },
    
    initDashboardView: function() {
        if (!this.state.currentUser) return;
        
        // Wait for DOM to render view before init map
        setTimeout(() => {
            this.renderMap();
        }, 300);
    },

    renderMap: function() {
        const ngoLoc = this.state.currentUser.location;
        
        // Init map if not exists
        if (!this.mapInstance) {
            this.mapInstance = L.map('map').setView([ngoLoc.lat, ngoLoc.lng], 13);
            L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
                attribution: '&copy; OpenStreetMap &copy; CARTO'
            }).addTo(this.mapInstance);
        } else {
            this.mapInstance.setView([ngoLoc.lat, ngoLoc.lng], 13);
        }

        this.updateMapMarkers();
        this.renderAlertsList();
    },

    updateMapMarkers: function() {
        // Clear old markers
        this.markers.forEach(m => this.mapInstance.removeLayer(m));
        this.markers = [];
        
        // Add NGO marker (Home)
        const ngoLoc = this.state.currentUser.location;
        const ngoIcon = L.divIcon({
            className: 'custom-div-icon',
            html: `<div style="background:var(--primary);color:white;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid white;box-shadow:var(--shadow-soft)"><i class="ph ph-house"></i></div>`,
            iconSize: [30, 30],
            iconAnchor: [15, 15]
        });
        
        const homeM = L.marker([ngoLoc.lat, ngoLoc.lng], {icon: ngoIcon})
            .addTo(this.mapInstance)
            .bindPopup(`<b>${this.state.currentUser.name}</b><br>Your Location`);
            
        this.markers.push(homeM);

        // Add Alert Markers
        const availableAlerts = this.getSortedAlerts();
        
        availableAlerts.forEach(alert => {
            const expTimeDate = new Date(alert.expiryTime);
            const hoursLeft = (expTimeDate.getTime() - Date.now()) / (1000 * 60 * 60);
            
            let colorCls = '';
            let rawColorHex = '';
            if (hoursLeft > 6) {
                colorCls = 'color: #10b981; font-weight: 600;'; // Green (Fresh)
                rawColorHex = '#10b981';
            } else {
                colorCls = 'color: #f59e0b; font-weight: 600;'; // Orange (Expiring soon)
                rawColorHex = '#f59e0b';
            }

            const foodIcon = L.divIcon({
                className: 'custom-div-icon',
                html: `<div style="background:${rawColorHex};color:white;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid white;box-shadow:var(--shadow-soft)"><i class="ph ph-pizza"></i></div>`,
                iconSize: [30, 30],
                iconAnchor: [15, 15]
            });
            const distStr = alert.distance < 1 ? '< 1 km' : alert.distance.toFixed(1) + ' km';

            const popupContent = `
                <div style="font-family: 'Outfit', sans-serif;">
                    <b style="font-size:1.1em">${alert.itemName}</b><br>
                    <span style="color:#666">${alert.quantity}</span><br>
                    Distance: ${distStr}<br>
                    <span style="${colorCls}">Expires: ${expTimeDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span><br>
                    <button onclick="app.claimFood('${alert.id}')" style="margin-top:8px;padding:4px 8px;background:var(--primary);color:white;border:none;border-radius:4px;cursor:pointer;">
                        Claim Food
                    </button>
                </div>
            `;
            
            const m = L.marker([alert.location.lat, alert.location.lng], {icon: foodIcon})
                .addTo(this.mapInstance)
                .bindPopup(popupContent);
                
            this.markers.push(m);
        });
    },

    getSortedAlerts: function() {
        const userLoc = this.state.currentUser.location;
        const available = this.state.db.alerts.filter(a => a.status === 'Available');
        
        // Inject distance
        available.forEach(a => {
            a.distance = calculateDistance(userLoc.lat, userLoc.lng, a.location.lat, a.location.lng);
        });
        
        // Sort by distance
        return available.sort((a, b) => a.distance - b.distance);
    },

    renderAlertsList: function() {
        const container = document.getElementById('alerts-container');
        const alerts = this.getSortedAlerts();
        
        if (alerts.length === 0) {
            container.innerHTML = '<p style="color:var(--text-muted);text-align:center;margin-top:2rem;">No food alerts currently available.</p>';
            return;
        }

        container.innerHTML = alerts.map(alert => {
            const distStr = alert.distance < 1 ? '< 1 km away' : alert.distance.toFixed(1) + ' km away';
            const expTimeDate = new Date(alert.expiryTime);
            const expTime = expTimeDate.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'});
            
            const hoursLeft = (expTimeDate.getTime() - Date.now()) / (1000 * 60 * 60);
            
            let colorCls = '';
            let bgCls = '';
            let tagHTML = '';
            if (hoursLeft > 6) {
                colorCls = 'color: #10b981; font-weight: 600;'; // Green
                bgCls = 'border-left: 4px solid #10b981;';
                tagHTML = '<span style="background: #d1fae5; color: #065f46; font-size: 0.75rem; padding: 2px 6px; border-radius: 4px; margin-left: 6px;">Fresh</span>';
            } else {
                colorCls = 'color: #f59e0b; font-weight: 600;'; // Orange
                bgCls = 'border-left: 4px solid #f59e0b;';
                tagHTML = `<span style="background: #fef3c7; color: #92400e; font-size: 0.75rem; padding: 2px 6px; border-radius: 4px; margin-left: 6px;">Expires in ${Math.max(0, Math.floor(hoursLeft))}h</span>`;
            }

            return `
                <div class="alert-card" style="${bgCls}" onclick="app.focusAlert('${alert.id}')">
                    <span class="dist-badge"><i class="ph ph-map-pin"></i> ${distStr}</span>
                    <h4 style="display:flex; align-items:center;">${alert.itemName} (${alert.quantity}) ${tagHTML}</h4>
                    <p style="margin-bottom:0.5rem;font-size:0.875rem"><i class="ph ph-clock"></i> <span style="${colorCls}">Expires at ${expTime}</span></p>
                    <p style="margin-bottom:0;font-size:0.875rem;color:var(--text-muted)">${alert.pickupAddress}</p>
                    <button class="btn-primary claim-btn" onclick="app.claimFood('${alert.id}', event)">
                        Claim Food
                    </button>
                </div>
            `;
        }).join('');
    },

    focusAlert: function(id) {
        const alert = this.state.db.alerts.find(a => a.id === id);
        if (alert && this.mapInstance) {
            this.mapInstance.flyTo([alert.location.lat, alert.location.lng], 15);
            // Re-render map popups to open the specific one is more complex, 
            // flying is good enough
        }
    },

    claimFood: function(id, event) {
        if(event) event.stopPropagation(); // prevent clicking card
        if(!confirm('Are you sure you want to claim this food? You must commit to picking it up promptly.')) return;
        
        const alertIndex = this.state.db.alerts.findIndex(a => a.id === id);
        if (alertIndex > -1) {
            this.state.db.alerts[alertIndex].status = 'Claimed';
            this.state.db.alerts[alertIndex].claimedBy = this.state.currentUser.id;
            this.saveDB('alerts');
            
            // Mock Email Notification
            console.log(`[EMAIL SEND] To: Donor => Your surplus food '${this.state.db.alerts[alertIndex].itemName}' has been claimed by ${this.state.currentUser.name}. Contact them at ${this.state.currentUser.email} or ${this.state.currentUser.phone}.`);
            
            this.showToast('Food claimed successfully! The donor has been notified with your details.', 'success');
            
            // Re-render
            this.updateMapMarkers();
            this.renderAlertsList();
        }
    },

    handleAdminLogin: function(e) {
        e.preventDefault();
        const u = document.getElementById('admin-user').value;
        const p = document.getElementById('admin-pass').value;
        if (u === 'FSC' && p === 'teamFSC15') {
            this.state.isAdminValid = true;
            this.showToast('Authenticated as Admin successfully.', 'success');
            document.getElementById('admin-login-form').reset();
            this.navigate('admin');
        } else {
            this.showToast('Invalid Username or Password.', 'error');
        }
    },

    initAdminLoginView: function() {},

    initAdminView: function() {
        const total = this.state.db.ngos.length;
        const activeAlerts = this.state.db.alerts.filter(a => a.status === 'Available').length;
        const claimedAlerts = this.state.db.alerts.filter(a => a.status === 'Claimed').length;
        
        document.getElementById('admin-stats').innerText = `Total Registered NGOs: ${total} | Available Food Alerts: ${activeAlerts} | Total Claims: ${claimedAlerts}`;
        document.getElementById('admin-food-saved').value = this.state.db.stats.foodSaved || '1,204 KGs';
    },

    initAvailableNgosView: function() {
        const totalNgos = this.state.db.ngos.length;
        const countBadge = document.getElementById('public-ngo-count');
        if (countBadge) {
            countBadge.innerText = totalNgos + ' Registered';
        }

        setTimeout(() => {
            this.renderPublicNgoMap();
        }, 300);
    },

    updateFoodSaved: function() {
        const val = document.getElementById('admin-food-saved').value || '1,204 KGs';
        this.state.db.stats.foodSaved = val;
        this.saveDB('stats');
        
        const heroStatObj = document.getElementById('hero-food-saved');
        if (heroStatObj) {
            heroStatObj.innerText = val;
        }
        
        this.showToast('Food Saved metric updated successfully!', 'success');
    },

    renderPublicNgoMap: function() {
        if (!this.adminMapInstance) {
            this.adminMapInstance = L.map('public-ngo-map').setView([40.7128, -74.0060], 11); // default near NY
            L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
                attribution: '&copy; OpenStreetMap'
            }).addTo(this.adminMapInstance);
        }

        // Clear Admin Markers
        this.adminMarkers.forEach(m => this.adminMapInstance.removeLayer(m));
        this.adminMarkers = [];

        const bounds = new L.LatLngBounds();
        
        // Add all NGOs
        this.state.db.ngos.forEach(ngo => {
            const icon = L.divIcon({
                className: 'custom-div-icon',
                html: `<div style="background:#8b5cf6;color:white;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:2px solid white;box-shadow:var(--shadow-soft)"><i class="ph ph-buildings"></i></div>`,
                iconSize: [30, 30],
                iconAnchor: [15, 15]
            });
            
            const popup = `<b>${ngo.name}</b><br>${ngo.email}<br>${ngo.phone}<br>Status: Verified`;
            const m = L.marker([ngo.location.lat, ngo.location.lng], {icon}).addTo(this.adminMapInstance).bindPopup(popup);
            this.adminMarkers.push(m);
            bounds.extend([ngo.location.lat, ngo.location.lng]);
        });

        if (this.state.db.ngos.length > 0) {
            this.adminMapInstance.fitBounds(bounds, { padding: [50, 50] });
        }
    }
};

// Start app
document.addEventListener('DOMContentLoaded', () => app.init());
