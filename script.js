// Global variables
let currentUser = null;
let localStream;
let remoteStream;
let peerConnection;
let currentCall = null;
let dataChannel;
let callStartTime;
let callTimer;
let onlineUsers = {};

// Firebase references
const usersRef = database.ref('users');
const callsRef = database.ref('calls');

// Configuration for WebRTC
const configuration = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' }
    ]
};

// DOM Elements
const authSection = document.getElementById('auth-section');
const usersSection = document.getElementById('users-section');
const callSection = document.getElementById('call-section');
const incomingCallModal = document.getElementById('incoming-call-modal');
const callNotification = document.getElementById('call-notification');

// Auth elements
const loginTab = document.getElementById('login-tab');
const registerTab = document.getElementById('register-tab');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const googleLoginBtn = document.getElementById('google-login');

// User elements
const userAvatar = document.getElementById('user-avatar');
const displayName = document.getElementById('display-name');
const displayEmail = document.getElementById('display-email');
const usersList = document.getElementById('users-list');
const searchUsers = document.getElementById('search-users');

// Video elements
const localVideo = document.getElementById('local-video');
const remoteVideo = document.getElementById('remote-video');
const localLabel = document.getElementById('local-label');
const remoteLabel = document.getElementById('remote-label');
const callStatus = document.getElementById('call-status');
const callDuration = document.getElementById('call-duration');

// Call control elements
const backToUsers = document.getElementById('back-to-users');
const toggleVideoBtn = document.getElementById('toggle-video-btn');
const toggleAudioBtn = document.getElementById('toggle-audio-btn');
const endCallBtn = document.getElementById('end-call-btn');
const acceptCallBtn = document.getElementById('accept-call-btn');
const rejectCallBtn = document.getElementById('reject-call-btn');
const callerInfo = document.getElementById('caller-info');
const logoutBtn = document.getElementById('logout-btn');

// Tab switching
loginTab.addEventListener('click', () => {
    loginTab.classList.add('active');
    registerTab.classList.remove('active');
    loginForm.classList.add('active');
    registerForm.classList.remove('active');
});

registerTab.addEventListener('click', () => {
    registerTab.classList.add('active');
    loginTab.classList.remove('active');
    registerForm.classList.add('active');
    loginForm.classList.remove('active');
});

// Email/Password Login
loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    
    try {
        const userCredential = await auth.signInWithEmailAndPassword(email, password);
        await handleUserLogin(userCredential.user);
    } catch (error) {
        showNotification(error.message, 'error');
    }
});

// Register
registerForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    
    const name = document.getElementById('register-name').value;
    const email = document.getElementById('register-email').value;
    const password = document.getElementById('register-password').value;
    const confirmPassword = document.getElementById('register-confirm-password').value;
    
    if (password !== confirmPassword) {
        showNotification('Passwords do not match', 'error');
        return;
    }
    
    try {
        const userCredential = await auth.createUserWithEmailAndPassword(email, password);
        await userCredential.user.updateProfile({
            displayName: name
        });
        await handleUserLogin(userCredential.user);
    } catch (error) {
        showNotification(error.message, 'error');
    }
});

// Google Login
googleLoginBtn.addEventListener('click', async () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    
    try {
        const result = await auth.signInWithPopup(provider);
        await handleUserLogin(result.user);
    } catch (error) {
        showNotification(error.message, 'error');
    }
});

// Handle user login
async function handleUserLogin(user) {
    currentUser = {
        uid: user.uid,
        name: user.displayName || user.email.split('@')[0],
        email: user.email,
        photoURL: user.photoURL
    };
    
    try {
        // Get user media
        localStream = await navigator.mediaDevices.getUserMedia({ 
            video: true, 
            audio: true 
        });
        localVideo.srcObject = localStream;
        localLabel.textContent = currentUser.name;

        // Update user display
        updateUserDisplay();

        // Register user in Firebase
        await usersRef.child(currentUser.uid).set({
            username: currentUser.name,
            email: currentUser.email,
            photoURL: currentUser.photoURL || '',
            status: 'online',
            lastSeen: firebase.database.ServerValue.TIMESTAMP
        });

        // Show users section
        authSection.classList.add('hidden');
        usersSection.classList.remove('hidden');
        
        // Set up presence system
        setupPresence();
        
        // Listen for users
        listenForUsers();
        
        // Listen for incoming calls
        listenForCalls();
        
    } catch (error) {
        console.error('Error accessing media devices:', error);
        showNotification('Could not access camera or microphone. Please check permissions.', 'error');
    }
}

// Update user display
function updateUserDisplay() {
    if (currentUser.photoURL) {
        userAvatar.innerHTML = `<img src="${currentUser.photoURL}" alt="avatar">`;
    } else {
        userAvatar.textContent = currentUser.name.charAt(0).toUpperCase();
    }
    displayName.textContent = currentUser.name;
    displayEmail.textContent = currentUser.email;
}

// Setup presence system
function setupPresence() {
    const userStatusRef = usersRef.child(currentUser.uid);
    
    // When user disconnects, update status
    userStatusRef.onDisconnect().update({
        status: 'offline',
        lastSeen: firebase.database.ServerValue.TIMESTAMP
    });
    
    // Update status on page unload
    window.addEventListener('beforeunload', () => {
        userStatusRef.update({
            status: 'offline',
            lastSeen: firebase.database.ServerValue.TIMESTAMP
        });
    });
    
    // Handle visibility change
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            userStatusRef.update({ status: 'away' });
        } else {
            userStatusRef.update({ status: 'online' });
        }
    });
}

// Listen for online users
function listenForUsers() {
    usersRef.on('value', (snapshot) => {
        onlineUsers = snapshot.val() || {};
        filterAndDisplayUsers();
    });
}

// Filter and display users
function filterAndDisplayUsers() {
    const searchTerm = searchUsers ? searchUsers.value.toLowerCase() : '';
    
    usersList.innerHTML = '';
    
    Object.entries(onlineUsers).forEach(([userId, user]) => {
        if (userId !== currentUser.uid && user.status !== 'offline') {
            if (!searchTerm || user.username.toLowerCase().includes(searchTerm)) {
                const userCard = createUserCard(userId, user);
                usersList.appendChild(userCard);
            }
        }
    });
}

// Search users
if (searchUsers) {
    searchUsers.addEventListener('input', filterAndDisplayUsers);
}

// Create user card
function createUserCard(userId, user) {
    const card = document.createElement('div');
    card.className = `user-card ${user.status}`;
    
    const userInfo = document.createElement('div');
    userInfo.className = 'user-info-compact';
    
    const avatar = document.createElement('div');
    avatar.className = 'user-avatar-small';
    
    if (user.photoURL) {
        avatar.innerHTML = `<img src="${user.photoURL}" alt="avatar" style="width:100%; height:100%; border-radius:50%; object-fit:cover;">`;
    } else {
        avatar.textContent = user.username.charAt(0).toUpperCase();
    }
    
    const details = document.createElement('div');
    details.className = 'user-details';
    
    const name = document.createElement('span');
    name.className = 'user-name';
    name.textContent = user.username;
    
    const status = document.createElement('span');
    status.className = `user-status ${user.status}`;
    status.innerHTML = `<i class="fas fa-circle"></i> ${user.status}`;
    
    details.appendChild(name);
    details.appendChild(status);
    
    userInfo.appendChild(avatar);
    userInfo.appendChild(details);
    
    const callBtn = document.createElement('button');
    callBtn.className = 'call-btn';
    callBtn.innerHTML = '<i class="fas fa-phone"></i> Call';
    callBtn.onclick = () => startCall(userId, user.username);
    
    card.appendChild(userInfo);
    card.appendChild(callBtn);
    
    return card;
}

// Listen for incoming calls
function listenForCalls() {
    callsRef.child(currentUser.uid).on('value', async (snapshot) => {
        const callData = snapshot.val();
        
        if (callData && callData.type === 'offer' && !currentCall) {
            // Show incoming call modal
            callerInfo.textContent = `${callData.username} is calling...`;
            incomingCallModal.classList.remove('hidden');
            
            // Play ringtone (optional)
            playRingtone();
            
            // Store call data
            currentCall = {
                from: callData.from,
                username: callData.username,
                offer: callData.offer
            };
        } else if (callData && callData.type === 'reject') {
            showNotification(`${callData.username} rejected your call`);
            cleanupCall();
        } else if (callData && callData.type === 'end') {
            showNotification('Call ended by other user');
            cleanupCall();
        }
    });
}

// Play ringtone (you can add an audio file)
function playRingtone() {
    // You can implement ringtone here if you have an audio file
    // const audio = new Audio('ringtone.mp3');
    // audio.loop = true;
    // audio.play();
}

// Start a call
async function startCall(targetUserId, targetUsername) {
    try {
        callStatus.textContent = `Calling ${targetUsername}...`;
        showNotification(`Calling ${targetUsername}...`);
        
        // Create peer connection
        peerConnection = new RTCPeerConnection(configuration);
        
        // Add local stream
        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });
        
        // Handle remote stream
        peerConnection.ontrack = (event) => {
            remoteVideo.srcObject = event.streams[0];
            remoteLabel.textContent = targetUsername;
        };
        
        // Handle ICE candidates
        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                callsRef.child(targetUserId).set({
                    type: 'ice-candidate',
                    candidate: event.candidate,
                    from: currentUser.uid,
                    username: currentUser.name
                });
            }
        };
        
        // Handle connection state changes
        peerConnection.onconnectionstatechange = () => {
            if (peerConnection.connectionState === 'connected') {
                callStatus.textContent = `Connected with ${targetUsername}`;
                startCallTimer();
            } else if (peerConnection.connectionState === 'disconnected' || 
                       peerConnection.connectionState === 'failed') {
                cleanupCall();
                showNotification('Call disconnected');
            }
        };
        
        // Create offer
        const offer = await peerConnection.createOffer();
        await peerConnection.setLocalDescription(offer);
        
        // Send offer to target user
        await callsRef.child(targetUserId).set({
            type: 'offer',
            offer: offer,
            from: currentUser.uid,
            username: currentUser.name
        });
        
        // Show call section
        usersSection.classList.add('hidden');
        callSection.classList.remove('hidden');
        
        // Set up call listener for this user
        setupCallListener(targetUserId);
        
    } catch (error) {
        console.error('Error starting call:', error);
        showNotification('Failed to start call', 'error');
        cleanupCall();
    }
}

// Set up call listener
function setupCallListener(targetUserId) {
    callsRef.child(currentUser.uid).on('value', async (snapshot) => {
        const data = snapshot.val();
        
        if (data && data.type === 'answer' && data.from === targetUserId) {
            await peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
        } else if (data && data.type === 'ice-candidate' && data.from === targetUserId) {
            await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
        } else if (data && data.type === 'end' && data.from === targetUserId) {
            showNotification('Call ended by other user');
            cleanupCall();
        }
    });
}

// Accept incoming call
acceptCallBtn.addEventListener('click', async () => {
    try {
        incomingCallModal.classList.add('hidden');
        stopRingtone();
        
        // Create peer connection
        peerConnection = new RTCPeerConnection(configuration);
        
        // Add local stream
        localStream.getTracks().forEach(track => {
            peerConnection.addTrack(track, localStream);
        });
        
        // Handle remote stream
        peerConnection.ontrack = (event) => {
            remoteVideo.srcObject = event.streams[0];
            remoteLabel.textContent = currentCall.username;
        };
        
        // Handle ICE candidates
        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                callsRef.child(currentCall.from).set({
                    type: 'ice-candidate',
                    candidate: event.candidate,
                    from: currentUser.uid,
                    username: currentUser.name
                });
            }
        };
        
        // Handle connection state changes
        peerConnection.onconnectionstatechange = () => {
            if (peerConnection.connectionState === 'connected') {
                callStatus.textContent = `Connected with ${currentCall.username}`;
                startCallTimer();
            }
        };
        
        // Set remote description
        await peerConnection.setRemoteDescription(new RTCSessionDescription(currentCall.offer));
        
        // Create answer
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        
        // Send answer
        await callsRef.child(currentCall.from).set({
            type: 'answer',
            answer: answer,
            from: currentUser.uid,
            username: currentUser.name
        });
        
        // Show call section
        usersSection.classList.add('hidden');
        callSection.classList.remove('hidden');
        
        // Set up call listener
        setupCallListener(currentCall.from);
        
        // Clean up the call data
        await callsRef.child(currentUser.uid).remove();
        
    } catch (error) {
        console.error('Error accepting call:', error);
        showNotification('Failed to accept call', 'error');
        cleanupCall();
    }
});

// Stop ringtone
function stopRingtone() {
    // You can implement stopping ringtone here
}

// Reject incoming call
rejectCallBtn.addEventListener('click', async () => {
    incomingCallModal.classList.add('hidden');
    stopRingtone();
    
    // Send rejection
    if (currentCall) {
        await callsRef.child(currentCall.from).set({
            type: 'reject',
            from: currentUser.uid,
            username: currentUser.name
        });
        currentCall = null;
    }
    
    // Clean up
    await callsRef.child(currentUser.uid).remove();
});

// Start call timer
function startCallTimer() {
    callStartTime = Date.now();
    callTimer = setInterval(() => {
        const duration = Math.floor((Date.now() - callStartTime) / 1000);
        const minutes = Math.floor(duration / 60);
        const seconds = duration % 60;
        callDuration.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }, 1000);
}

// Toggle video
toggleVideoBtn.addEventListener('click', () => {
    const videoTrack = localStream.getVideoTracks()[0];
    if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        toggleVideoBtn.classList.toggle('active');
        toggleVideoBtn.classList.toggle('inactive');
        toggleVideoBtn.innerHTML = videoTrack.enabled ? 
            '<i class="fas fa-video"></i>' : 
            '<i class="fas fa-video-slash"></i>';
    }
});

// Toggle audio
toggleAudioBtn.addEventListener('click', () => {
    const audioTrack = localStream.getAudioTracks()[0];
    if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        toggleAudioBtn.classList.toggle('active');
        toggleAudioBtn.classList.toggle('inactive');
        toggleAudioBtn.innerHTML = audioTrack.enabled ? 
            '<i class="fas fa-microphone"></i>' : 
            '<i class="fas fa-microphone-slash"></i>';
    }
});

// End call
endCallBtn.addEventListener('click', async () => {
    await endCall();
});

// Back to users
backToUsers.addEventListener('click', async () => {
    await endCall();
});

// End call function
async function endCall() {
    // Send end call signal to other user
    if (currentCall) {
        await callsRef.child(currentCall.from).set({
            type: 'end',
            from: currentUser.uid,
            username: currentUser.name
        });
    }
    
    cleanupCall();
}

// Cleanup call
function cleanupCall() {
    // Close peer connection
    if (peerConnection) {
        peerConnection.close();
        peerConnection = null;
    }
    
    // Clear remote video
    remoteVideo.srcObject = null;
    remoteLabel.textContent = '';
    
    // Stop timer
    if (callTimer) {
        clearInterval(callTimer);
        callTimer = null;
    }
    
    // Reset call duration
    callDuration.textContent = '00:00';
    
    // Show users section
    callSection.classList.add('hidden');
    usersSection.classList.remove('hidden');
    
    // Clean up call data
    if (currentCall) {
        callsRef.child(currentUser.uid).off();
        currentCall = null;
    }
}

// Logout
logoutBtn.addEventListener('click', async () => {
    try {
        // Update user status
        await usersRef.child(currentUser.uid).update({
            status: 'offline',
            lastSeen: firebase.database.ServerValue.TIMESTAMP
        });
        
        // End any active call
        await endCall();
        
        // Stop local stream
        if (localStream) {
            localStream.getTracks().forEach(track => track.stop());
            localStream = null;
        }
        
        // Sign out
        await auth.signOut();
        
        // Reset UI
        currentUser = null;
        usersSection.classList.add('hidden');
        callSection.classList.add('hidden');
        authSection.classList.remove('hidden');
        
        // Reset forms
        loginForm.reset();
        registerForm.reset();
        
    } catch (error) {
        console.error('Error logging out:', error);
    }
});

// Show notification
function showNotification(message, type = 'success') {
    callNotification.textContent = message;
    callNotification.className = `notification ${type}`;
    callNotification.classList.remove('hidden');
    
    setTimeout(() => {
        callNotification.classList.add('hidden');
    }, 3000);
}

// Check auth state on load
auth.onAuthStateChanged(async (user) => {
    if (user) {
        try {
            // Get user media
            localStream = await navigator.mediaDevices.getUserMedia({ 
                video: true, 
                audio: true 
            });
            localVideo.srcObject = localStream;
            
            currentUser = {
                uid: user.uid,
                name: user.displayName || user.email.split('@')[0],
                email: user.email,
                photoURL: user.photoURL
            };
            
            localLabel.textContent = currentUser.name;
            updateUserDisplay();
            
            // Register user in Firebase
            await usersRef.child(currentUser.uid).set({
                username: currentUser.name,
                email: currentUser.email,
                photoURL: currentUser.photoURL || '',
                status: 'online',
                lastSeen: firebase.database.ServerValue.TIMESTAMP
            });
            
            // Show users section
            authSection.classList.add('hidden');
            usersSection.classList.remove('hidden');
            
            // Set up presence
            setupPresence();
            
            // Listen for users
            listenForUsers();
            
            // Listen for incoming calls
            listenForCalls();
            
        } catch (error) {
            console.error('Error setting up after auth:', error);
            showNotification('Error accessing camera/microphone', 'error');
        }
    } else {
        // Show auth section
        authSection.classList.remove('hidden');
        usersSection.classList.add('hidden');
        callSection.classList.add('hidden');
    }
});