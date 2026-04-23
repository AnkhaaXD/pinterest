import React, { useState, useEffect, useRef } from "react";
import Masonry from "react-masonry-css";
import { auth, db } from './firebase';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  onAuthStateChanged,
  updateProfile
} from 'firebase/auth';
import { 
  collection, 
  addDoc, 
  getDocs, 
  query, 
  orderBy, 
  serverTimestamp,
  doc,
  updateDoc,
  deleteDoc,
  where,
  increment,
  getDoc,
  setDoc,
  arrayUnion
} from 'firebase/firestore';
import { 
  ref, 
  uploadBytes, 
  getDownloadURL, 
  deleteObject 
} from 'firebase/storage';
import { storage } from './firebase';

// Replace Unsplash API key with Pexels API key
const PEXELS_API_KEY = "UjorCKWFyMXeSPBgyGQT93bJxVAgmsYkGOC3XEI3dpbba5EgEnLysmM2";
const MAX_PREFETCH_ENTRIES = 100;

// Theme colors
const lightTheme = {
  background: "#ffffff",
  text: "#000000",
  secondaryText: "#666666",
  border: "#e1e1e1",
  cardBackground: "#ffffff",
  modalBackground: "rgba(0, 0, 0, 0.85)",
  inputBackground: "#efefef",
  buttonBackground: "#e60023",
  buttonText: "#ffffff",
  tagBackground: "#f5f5f5",
  sidePanelBackground: "#ffffff",
  uploadModalBackground: "#27272a",
  loadingBackground: "#18181b",
};

const darkTheme = {
  background: "#18181b",
  text: "#ffffff",
  secondaryText: "#a1a1aa",
  border: "#27272a",
  cardBackground: "#27272a",
  modalBackground: "rgba(0, 0, 0, 0.95)",
  inputBackground: "#3f3f46",
  buttonBackground: "#e60023",
  buttonText: "#ffffff",
  tagBackground: "#3f3f46",
  sidePanelBackground: "#27272a",
  uploadModalBackground: "#18181b",
  loadingBackground: "#09090b",
};

const App = () => {
  const [entries, setEntries] = useState([]);
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadedImages, setLoadedImages] = useState(new Set());
  const [isZoomed, setIsZoomed] = useState(false);
  const modalRef = useRef(null);
  const [highResLoaded, setHighResLoaded] = useState(false);
  const [loadedThumbnails, setLoadedThumbnails] = useState(new Set());
  const [sidePanelEntry, setSidePanelEntry] = useState(null);
  const [page, setPage] = useState(1);
  const [isDarkMode, setIsDarkMode] = useState(window.matchMedia('(prefers-color-scheme: dark)').matches);
  const observer = useRef(null);
  const lastEntryRef = useRef(null);
  
  // New state for modals and panels
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showNotificationsPanel, setShowNotificationsPanel] = useState(false);
  const [showChatPanel, setShowChatPanel] = useState(false);
  const [currentView, setCurrentView] = useState('home'); // 'home', 'saved'
  const [notifications, setNotifications] = useState([
    { id: 1, text: "John liked your pin", time: "2m ago" },
    { id: 2, text: "New follower: Sarah", time: "5m ago" },
    { id: 3, text: "Your pin was saved 5 times", time: "1h ago" },
  ]);
  const [messages, setMessages] = useState([
    { id: 1, user: "Sarah", text: "Hey, I love your pins!", time: "2m ago" },
    { id: 2, user: "John", text: "Can I use your photo?", time: "5m ago" },
  ]);
  const [user, setUser] = useState(null);
  const [pins, setPins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [userProfile, setUserProfile] = useState(null);
  const [likedPins, setLikedPins] = useState(new Set());
  const [savedPins, setSavedPins] = useState(new Set());
  const [comments, setComments] = useState({});
  const [authError, setAuthError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const profileDropdownRef = useRef(null);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  // Auth state observer
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Fetch pins
  useEffect(() => {
    const fetchPins = async () => {
      try {
        const q = query(collection(db, 'pins'), orderBy('timestamp', 'desc'));
        const querySnapshot = await getDocs(q);
        const pinsData = querySnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        setPins(pinsData);
      } catch (error) {
        console.error('Error fetching pins:', error);
      }
    };

    if (user) {
      fetchPins();
    }
  }, [user]);

  // Handle Google Sign In
  const handleGoogleSignIn = async () => {
    try {
      setAuthError(null);
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      
      // Create or update user profile
      const userRef = doc(db, 'users', result.user.uid);
      const userDoc = await getDoc(userRef);
      
      if (!userDoc.exists()) {
        await setDoc(userRef, {
          email: result.user.email,
          displayName: result.user.displayName,
          photoURL: result.user.photoURL,
          createdAt: serverTimestamp(),
          bio: '',
          followers: 0,
          following: 0,
          pins: 0
        });
      }

      // Set current view to home after successful login
      setCurrentView('home');
      setShowLoginPrompt(false);
    } catch (error) {
      console.error('Error signing in with Google:', error);
      setAuthError(error.message);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };

  // Fetch user profile
  useEffect(() => {
    const fetchUserProfile = async () => {
      if (user) {
        try {
          const userDoc = await getDoc(doc(db, 'users', user.uid));
          if (userDoc.exists()) {
            setUserProfile(userDoc.data());
          } else {
            // Create new user profile
            const newProfile = {
              email: user.email,
              displayName: user.displayName,
              photoURL: user.photoURL,
              createdAt: serverTimestamp(),
              bio: '',
              followers: 0,
              following: 0,
              pins: 0
            };
            await setDoc(doc(db, 'users', user.uid), newProfile);
            setUserProfile(newProfile);
          }
        } catch (error) {
          console.error('Error fetching user profile:', error);
        }
      }
    };
    fetchUserProfile();
  }, [user]);

  // Fetch user's liked and saved pins
  useEffect(() => {
    const fetchUserInteractions = async () => {
      if (user) {
        try {
          const likesQuery = query(collection(db, 'likes'), where('userId', '==', user.uid));
          const savesQuery = query(collection(db, 'saves'), where('userId', '==', user.uid));
          
          const [likesSnapshot, savesSnapshot] = await Promise.all([
            getDocs(likesQuery),
            getDocs(savesQuery)
          ]);

          const likedPinsSet = new Set(likesSnapshot.docs.map(doc => doc.data().pinId));
          const savedPinsSet = new Set(savesSnapshot.docs.map(doc => doc.data().pinId));

          setLikedPins(likedPinsSet);
          setSavedPins(savedPinsSet);
        } catch (error) {
          console.error('Error fetching user interactions:', error);
        }
      }
    };
    fetchUserInteractions();
  }, [user]);

  // Handle image upload
  const handleImageUpload = async (file) => {
    try {
      setUploading(true);
      setUploadProgress(0);
      
      // Create a storage reference
      const storageRef = ref(storage, `pins/${user.uid}/${Date.now()}_${file.name}`);
      
      // Upload the file
      const uploadTask = uploadBytes(storageRef, file);
      
      // Monitor upload progress
      uploadTask.on('state_changed',
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
          setUploadProgress(progress);
        },
        (error) => {
          console.error('Error uploading image:', error);
          setAuthError('Failed to upload image. Please try again.');
          setUploading(false);
        },
        async () => {
          try {
            // Get download URL
            const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
            setUploading(false);
            return downloadURL;
          } catch (error) {
            console.error('Error getting download URL:', error);
            setAuthError('Failed to get image URL. Please try again.');
            setUploading(false);
          }
        }
      );
    } catch (error) {
      console.error('Error in handleImageUpload:', error);
      setAuthError('Failed to upload image. Please try again.');
      setUploading(false);
    }
  };

  // Handle pin creation with image upload
  const handleCreatePin = async (pinData, imageFile) => {
    try {
      setUploading(true);
      setAuthError(null);
      
      // Upload image first
      const imageUrl = await handleImageUpload(imageFile);
      
      if (!imageUrl) {
        throw new Error('Failed to upload image');
      }

      // Create pin document
      const pinRef = await addDoc(collection(db, 'pins'), {
        ...pinData,
        imageUrl,
        userId: user.uid,
        userEmail: user.email,
        timestamp: serverTimestamp(),
        likes: 0,
        saves: 0,
        comments: []
      });

      // Update user's pin count
      await updateDoc(doc(db, 'users', user.uid), {
        pins: increment(1)
      });

      setShowUploadModal(false);
      setUploading(false);
    } catch (error) {
      console.error('Error creating pin:', error);
      setAuthError('Failed to create pin. Please try again.');
      setUploading(false);
    }
  };

  // Handle pin like
  const handleLikePin = async (pinId) => {
    if (!user) {
      setShowLoginPrompt(true);
      return;
    }
    try {
      const likeRef = doc(db, 'likes', `${user.uid}_${pinId}`);
      const pinRef = doc(db, 'pins', pinId);

      if (likedPins.has(pinId)) {
        await deleteDoc(likeRef);
        await updateDoc(pinRef, {
          likes: increment(-1)
        });
        setLikedPins(prev => {
          const newSet = new Set(prev);
          newSet.delete(pinId);
          return newSet;
        });
      } else {
        await setDoc(likeRef, {
          userId: user.uid,
          pinId,
          timestamp: serverTimestamp()
        });
        await updateDoc(pinRef, {
          likes: increment(1)
        });
        setLikedPins(prev => new Set([...prev, pinId]));
      }
    } catch (error) {
      console.error('Error toggling like:', error);
    }
  };

  // Handle pin save
  const handleSavePin = async (pinId) => {
    if (!user) {
      setShowLoginPrompt(true);
      return;
    }
    try {
      const saveRef = doc(db, 'saves', `${user.uid}_${pinId}`);
      const pinRef = doc(db, 'pins', pinId);

      if (savedPins.has(pinId)) {
        await deleteDoc(saveRef);
        await updateDoc(pinRef, {
          saves: increment(-1)
        });
        setSavedPins(prev => {
          const newSet = new Set(prev);
          newSet.delete(pinId);
          return newSet;
        });
      } else {
        await setDoc(saveRef, {
          userId: user.uid,
          pinId,
          timestamp: serverTimestamp()
        });
        await updateDoc(pinRef, {
          saves: increment(1)
        });
        setSavedPins(prev => new Set([...prev, pinId]));
      }
    } catch (error) {
      console.error('Error toggling save:', error);
    }
  };

  // Handle comment submission
  const handleAddComment = async (pinId, commentText) => {
    if (!user) {
      setShowLoginPrompt(true);
      return;
    }
    try {
      const pinRef = doc(db, 'pins', pinId);
      const comment = {
        id: Date.now().toString(),
        userId: user.uid,
        userEmail: user.email,
        text: commentText,
        timestamp: serverTimestamp()
      };

      await updateDoc(pinRef, {
        comments: arrayUnion(comment)
      });

      setComments(prev => ({
        ...prev,
        [pinId]: [...(prev[pinId] || []), comment]
      }));
    } catch (error) {
      console.error('Error adding comment:', error);
    }
  };

  // Handle profile update
  const handleUpdateProfile = async (profileData) => {
    try {
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        ...profileData,
        updatedAt: serverTimestamp()
      });
      setUserProfile(prev => ({ ...prev, ...profileData }));
    } catch (error) {
      console.error('Error updating profile:', error);
    }
  };

  // Check system color scheme preference
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    setIsDarkMode(mediaQuery.matches);

    const handleChange = (e) => {
      setIsDarkMode(e.matches);
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const theme = isDarkMode ? darkTheme : lightTheme;

  // Replace fetchUnsplashImages with fetchPexelsImages
  const fetchPexelsImages = async (pageNum = 1) => {
    try {
      console.log('Fetching Pexels images, page:', pageNum);
      const response = await fetch(
        `https://api.pexels.com/v1/curated?per_page=20&page=${pageNum}`,
        {
          headers: {
            'Authorization': PEXELS_API_KEY
          }
        }
      );
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      console.log('Pexels API response:', data);
      
      if (!data.photos || !Array.isArray(data.photos)) {
        console.error('Invalid response format from Pexels API');
        return [];
      }

      const newEntries = data.photos.map(photo => {
        if (!photo.src || !photo.src.medium) {
          console.warn('Photo missing required fields:', photo);
          return null;
        }
        
        return {
          id: `pexels-${photo.id}-${Date.now()}`,
          title: photo.alt || generateTitle(),
          date: photo.created_at ? new Date(photo.created_at).toISOString() : new Date().toISOString(),
          media: photo.src.medium,
          width: photo.width || 800,
          height: photo.height || 600,
          highResMedia: photo.src.large2x || photo.src.large || photo.src.medium,
          user: {
            name: photo.photographer || 'Unknown Photographer',
            profileImage: "https://i.pravatar.cc/150?img=" + Math.floor(Math.random() * 70),
            username: (photo.photographer || 'unknown').toLowerCase().replace(/\s+/g, '')
          },
          likes: Math.floor(Math.random() * 1000),
          downloads: Math.floor(Math.random() * 500)
        };
      }).filter(entry => entry !== null);

      console.log('Processed entries:', newEntries);
      setEntries(prev => [...prev, ...newEntries]);
      return newEntries;
    } catch (error) {
      console.error("Error fetching from Pexels:", error);
      // Fallback to random images if Pexels API fails
      const fallbackEntries = Array(20).fill(null).map((_, index) => {
        const randomImage = getRandomImage();
        return {
          id: `fallback-${Date.now()}-${index}`,
          title: generateTitle(),
          date: new Date().toISOString(),
          media: randomImage.url,
          width: randomImage.width,
          height: randomImage.height,
          highResMedia: randomImage.highResUrl,
          user: {
            name: 'Random User',
            profileImage: "https://i.pravatar.cc/150?img=" + Math.floor(Math.random() * 70),
            username: 'randomuser'
          },
          likes: Math.floor(Math.random() * 1000),
          downloads: Math.floor(Math.random() * 500)
        };
      });
      
      setEntries(prev => [...prev, ...fallbackEntries]);
      return fallbackEntries;
    }
  };

  // Update the initial load useEffect
  useEffect(() => {
    fetchPexelsImages();
    const timeout = setTimeout(() => setIsLoading(false), 1000);
    return () => clearTimeout(timeout);
  }, []);

  // Update the infinite scroll useEffect — only fetch more Pexels images on home view
  useEffect(() => {
    if (observer.current) observer.current.disconnect();
    if (currentView !== 'home') return; // no infinite scroll on saved view
    observer.current = new IntersectionObserver((observedEntries) => {
      if (observedEntries[0].isIntersecting && entries.length < MAX_PREFETCH_ENTRIES) {
        setPage(prev => prev + 1);
        fetchPexelsImages(page + 1);
      }
    });
    if (lastEntryRef.current) {
      observer.current.observe(lastEntryRef.current);
    }
  }, [entries, page, currentView]);

  // Normalize a Firebase pin into the same shape as a Pexels entry
  const normalizePinToEntry = (pin) => ({
    id: pin.id,
    title: pin.title || 'Untitled',
    description: pin.description || '',
    date: pin.timestamp?.toDate?.() ? pin.timestamp.toDate().toISOString() : new Date().toISOString(),
    media: pin.imageUrl,
    width: pin.width || 800,
    height: pin.height || 600,
    highResMedia: pin.imageUrl,
    user: {
      name: pin.userEmail || 'Unknown',
      profileImage: pin.userPhotoURL || `https://i.pravatar.cc/150?u=${pin.userId}`,
      username: (pin.userEmail || 'unknown').split('@')[0],
    },
    likes: pin.likes || 0,
    downloads: pin.saves || 0,
    tags: pin.tags || [],
    isFirebasePin: true,
  });

  // Build the list of entries to display based on current view
  const displayEntries = React.useMemo(() => {
    if (currentView === 'saved') {
      // In saved view, show only the user's saved Firebase pins
      return pins.map(normalizePinToEntry);
    }
    // In home view, show Firebase pins first, then Pexels entries
    const normalizedPins = pins.map(normalizePinToEntry);
    // Deduplicate by id in case of overlap
    const pexelsOnly = entries.filter(
      (e) => !normalizedPins.some((p) => p.id === e.id)
    );
    return [...normalizedPins, ...pexelsOnly];
  }, [currentView, pins, entries]);

  const breakpointColumnsObj = {
    default: 6,
    1920: 5,
    1600: 4,
    1280: 3,
    960: 2,
    600: 1
  };

  // Predefined categories for more meaningful titles
  const categories = [
    "Travel", "Food", "Nature", "Architecture", "Art", 
    "Technology", "Sports", "Music", "Fashion", "Design"
  ];

  const getRandomImage = () => {
    // Create more varied image sizes with higher resolution
    const gridWidth = 800;
    const gridHeight = 1000;
    const highResWidth = 1800;
    const highResHeight = 2200;
    const imageId = Math.floor(Math.random() * 1000);
    return {
      url: `https://picsum.photos/seed/${imageId}/${gridWidth}/${gridHeight}`,
      width: gridWidth,
      height: gridHeight,
      highResUrl: `https://picsum.photos/seed/${imageId}/${highResWidth}/${highResHeight}`
    };
  };

  const generateTitle = () => {
    const category = categories[Math.floor(Math.random() * categories.length)];
    const adjectives = ["Beautiful", "Amazing", "Stunning", "Incredible", "Wonderful", "Magical"];
    const adjective = adjectives[Math.floor(Math.random() * adjectives.length)];
    return `${adjective} ${category} Moment`;
  };

  const formatDate = (date) => {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const d = new Date(date);
    return `${months[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  };

  const calculateLifeProgress = () => {
    const birthDate = new Date("2000-01-01");
    const deathDate = new Date("2075-01-01");
    const currentDate = new Date();
    return ((currentDate - birthDate) / (deathDate - birthDate)) * 100;
  };

  const [lifeProgress, setLifeProgress] = useState(calculateLifeProgress());

  useEffect(() => {
    const interval = setInterval(() => {
      setLifeProgress(calculateLifeProgress());
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  // Add keyboard event listener for closing modal
  useEffect(() => {
    const handleKeyPress = (e) => {
      if (e.key === 'Escape' && selectedEntry) {
        setSelectedEntry(null);
        setIsZoomed(false);
      }
    };
    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [selectedEntry]);

  // Prevent body scroll when modal is open
  useEffect(() => {
    if (selectedEntry) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [selectedEntry]);

  // Handle click outside modal
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (modalRef.current && !modalRef.current.contains(event.target)) {
        setSelectedEntry(null);
        setIsZoomed(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Reset highResLoaded when modal opens
  useEffect(() => {
    if (selectedEntry) setHighResLoaded(false);
  }, [selectedEntry]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target)) {
        setShowProfileDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle profile picture click
  const handleProfileClick = () => {
    setShowProfileDropdown(!showProfileDropdown);
  };

  // Handle profile picture update
  const handleProfilePictureUpdate = async (event) => {
    try {
      const file = event.target.files[0];
      if (!file) return;

      setUploading(true);
      setAuthError(null);

      // Upload new profile picture
      const storageRef = ref(storage, `profile_pictures/${user.uid}/${Date.now()}_${file.name}`);
      const uploadTask = uploadBytes(storageRef, file);

      uploadTask.on('state_changed',
        (snapshot) => {
          const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
          setUploadProgress(progress);
        },
        (error) => {
          console.error('Error uploading profile picture:', error);
          setAuthError('Failed to upload profile picture. Please try again.');
          setUploading(false);
        },
        async () => {
          try {
            const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
            
            // Update user profile
            await updateProfile(auth.currentUser, {
              photoURL: downloadURL
            });

            // Update user document in Firestore
            await updateDoc(doc(db, 'users', user.uid), {
              photoURL: downloadURL,
              updatedAt: serverTimestamp()
            });

            setUploading(false);
            setShowProfileDropdown(false);
          } catch (error) {
            console.error('Error updating profile:', error);
            setAuthError('Failed to update profile. Please try again.');
            setUploading(false);
          }
        }
      );
    } catch (error) {
      console.error('Error in handleProfilePictureUpdate:', error);
      setAuthError('Failed to update profile picture. Please try again.');
      setUploading(false);
    }
  };

  // Add function to fetch saved pins
  const fetchSavedPins = async () => {
    if (!user) return;
    try {
      const savesQuery = query(collection(db, 'saves'), where('userId', '==', user.uid));
      const savesSnapshot = await getDocs(savesQuery);
      const savedPinIds = savesSnapshot.docs.map(doc => doc.data().pinId);
      
      if (savedPinIds.length > 0) {
        const pinsQuery = query(collection(db, 'pins'), where('__name__', 'in', savedPinIds));
        const pinsSnapshot = await getDocs(pinsQuery);
        const savedPinsData = pinsSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
        setPins(savedPinsData);
      } else {
        setPins([]);
      }
    } catch (error) {
      console.error('Error fetching saved pins:', error);
    }
  };

  // Update useEffect to fetch saved pins when view changes
  useEffect(() => {
    if (user) {
      if (currentView === 'saved') {
        fetchSavedPins();
      } else {
        // Fetch all pins for home view
        const fetchPins = async () => {
          try {
            const q = query(collection(db, 'pins'), orderBy('timestamp', 'desc'));
            const querySnapshot = await getDocs(q);
            const pinsData = querySnapshot.docs.map(doc => ({
              id: doc.id,
              ...doc.data()
            }));
            setPins(pinsData);
          } catch (error) {
            console.error('Error fetching pins:', error);
          }
        };
        fetchPins();
      }
    }
  }, [user, currentView]);

  return (
    <div
      style={{
        backgroundColor: theme.background,
        minHeight: "100vh",
        padding: "1rem",
        fontFamily: "system-ui, -apple-system, sans-serif",
        position: "relative",
        overflow: isLoading ? "hidden" : "auto",
        maxWidth: "100vw",
        color: theme.text,
      }}
    >
      {/* Auth Error Message */}
      {authError && (
        <div
          style={{
            position: 'fixed',
            top: '1rem',
            left: '50%',
            transform: 'translateX(-50%)',
            backgroundColor: '#ff4444',
            color: 'white',
            padding: '1rem',
            borderRadius: '0.5rem',
            zIndex: 9999,
            boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
          }}
        >
          {authError}
          <button
            onClick={() => setAuthError(null)}
            style={{
              marginLeft: '1rem',
              background: 'none',
              border: 'none',
              color: 'white',
              cursor: 'pointer',
            }}
          >
            ×
          </button>
        </div>
      )}

      {/* Header */}
      <header
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          height: "64px",
          backgroundColor: theme.background,
          borderBottom: `1px solid ${theme.border}`,
          zIndex: 1000,
          display: "flex",
          alignItems: "center",
          padding: "0 1rem",
          justifyContent: "space-between",
        }}
      >
        {/* Left section - Logo and Search */}
        <div style={{ display: "flex", alignItems: "center", gap: "1rem", flex: 1 }}>
          <button
            onClick={() => setCurrentView('home')}
            style={{
              background: "none",
              border: "none",
              padding: "0.5rem",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
            }}
          >
            <svg width="32" height="32" viewBox="0 0 24 24" fill={theme.buttonBackground}>
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/>
            </svg>
          </button>
          <div style={{ 
            position: "relative",
            width: "100%",
            maxWidth: "300px",
            display: window.innerWidth <= 500 ? "none" : "block",
          }}>
            <input
              type="text"
              placeholder="Search"
              style={{
                width: "100%",
                padding: "0.75rem 1rem 0.75rem 2.5rem",
                borderRadius: "24px",
                border: "none",
                backgroundColor: theme.inputBackground,
                fontSize: "0.9rem",
                color: theme.text,
              }}
            />
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke={theme.secondaryText}
              strokeWidth="2"
              style={{
                position: "absolute",
                left: "0.75rem",
                top: "50%",
                transform: "translateY(-50%)",
              }}
            >
              <circle cx="11" cy="11" r="8"/>
              <path d="M21 21l-4.35-4.35"/>
            </svg>
          </div>
        </div>

        {/* Center section - Navigation (hidden on mobile) */}
        <div style={{ 
          display: window.innerWidth <= 768 ? "none" : "flex", 
          gap: "1.5rem", 
          alignItems: "center",
          margin: "0 2rem",
        }}>
          <button
            onClick={() => setCurrentView('home')}
            style={{
              background: "none",
              border: "none",
              color: currentView === 'home' ? theme.buttonBackground : theme.text,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              fontSize: "0.9rem",
              fontWeight: "500",
              padding: "0.5rem 1rem",
              borderRadius: "24px",
              transition: "background-color 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = theme.inputBackground;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "transparent";
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
              <polyline points="9 22 9 12 15 12 15 22"/>
            </svg>
            Home
          </button>
          <button
            onClick={() => setCurrentView('saved')}
            style={{
              background: "none",
              border: "none",
              color: currentView === 'saved' ? theme.buttonBackground : theme.text,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              fontSize: "0.9rem",
              fontWeight: "500",
              padding: "0.5rem 1rem",
              borderRadius: "24px",
              transition: "background-color 0.2s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = theme.inputBackground;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = "transparent";
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
            </svg>
            Saved
          </button>
        </div>

        {/* Right section - Actions */}
        <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
          {user ? (
            <>
              {/* Notifications (hidden on mobile) */}
              <button
                onClick={() => setShowNotificationsPanel(!showNotificationsPanel)}
                style={{
                  display: window.innerWidth <= 768 ? "none" : "flex",
                  background: "none",
                  border: "none",
                  color: theme.text,
                  cursor: "pointer",
                  padding: "0.5rem",
                  borderRadius: "50%",
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                  transition: "background-color 0.2s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = theme.inputBackground;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
                  <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
                </svg>
                {notifications.length > 0 && (
                  <span style={{
                    position: "absolute",
                    top: "0",
                    right: "0",
                    backgroundColor: theme.buttonBackground,
                    color: theme.buttonText,
                    fontSize: "0.75rem",
                    padding: "0.25rem 0.5rem",
                    borderRadius: "12px",
                    minWidth: "20px",
                    textAlign: "center",
                  }}>
                    {notifications.length}
                  </span>
                )}
              </button>

              {/* Profile (hidden on mobile) */}
              <div style={{ 
                position: 'relative',
                display: window.innerWidth <= 768 ? "none" : "block",
              }} ref={profileDropdownRef}>
                <button
                  onClick={handleProfileClick}
                  style={{
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    padding: "0.25rem",
                    borderRadius: "50%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    transition: "transform 0.2s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = "scale(1.1)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = "scale(1)";
                  }}
                >
                  <img
                    src={user?.photoURL || "https://i.pravatar.cc/150?img=3"}
                    alt="Profile"
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "50%",
                      objectFit: "cover",
                    }}
                  />
                </button>
              </div>
            </>
          ) : (
            <button
              onClick={handleGoogleSignIn}
              style={{
                display: window.innerWidth <= 768 ? "none" : "block",
                background: theme.buttonBackground,
                color: theme.buttonText,
                border: "none",
                padding: "0.75rem 1.5rem",
                borderRadius: "24px",
                fontSize: "0.9rem",
                fontWeight: "500",
                cursor: "pointer",
                transition: "transform 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "scale(1.05)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "scale(1)";
              }}
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      {/* Notifications Panel */}
      {showNotificationsPanel && (
        <div
          style={{
            position: "fixed",
            top: "80px",
            right: "1rem",
            width: "320px",
            backgroundColor: theme.cardBackground,
            borderRadius: "12px",
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            zIndex: 1001,
            padding: "1rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <h3 style={{ margin: 0, color: theme.text }}>Notifications</h3>
            <button
              onClick={() => setShowNotificationsPanel(false)}
              style={{
                background: "none",
                border: "none",
                color: theme.text,
                cursor: "pointer",
                padding: "0.5rem",
              }}
            >
              ×
            </button>
          </div>
          <div style={{ maxHeight: "400px", overflowY: "auto" }}>
            {notifications.map((notification) => (
              <div
                key={notification.id}
                style={{
                  padding: "0.75rem",
                  borderBottom: `1px solid ${theme.border}`,
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = theme.inputBackground;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <div style={{ color: theme.text }}>{notification.text}</div>
                <div style={{ color: theme.secondaryText, fontSize: "0.8rem" }}>{notification.time}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Chat Panel */}
      {showChatPanel && (
        <div
          style={{
            position: "fixed",
            top: "80px",
            right: "1rem",
            width: "320px",
            backgroundColor: theme.cardBackground,
            borderRadius: "12px",
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            zIndex: 1001,
            padding: "1rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
            <h3 style={{ margin: 0, color: theme.text }}>Messages</h3>
            <button
              onClick={() => setShowChatPanel(false)}
              style={{
                background: "none",
                border: "none",
                color: theme.text,
                cursor: "pointer",
                padding: "0.5rem",
              }}
            >
              ×
            </button>
          </div>
          <div style={{ maxHeight: "400px", overflowY: "auto" }}>
            {messages.map((message) => (
              <div
                key={message.id}
                style={{
                  padding: "0.75rem",
                  borderBottom: `1px solid ${theme.border}`,
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = theme.inputBackground;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <div style={{ color: theme.text, fontWeight: "500" }}>{message.user}</div>
                <div style={{ color: theme.text }}>{message.text}</div>
                <div style={{ color: theme.secondaryText, fontSize: "0.8rem" }}>{message.time}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettingsModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: theme.modalBackground,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 2000,
          }}
          onClick={() => setShowSettingsModal(false)}
        >
          <div
            style={{
              backgroundColor: theme.cardBackground,
              borderRadius: "12px",
              padding: "2rem",
              width: "90%",
              maxWidth: "400px",
              color: theme.text,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ margin: "0 0 1.5rem 0" }}>Settings</h2>
            
            {/* Theme Toggle */}
            <div style={{ marginBottom: "1.5rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                <span>Dark Mode</span>
                <button
                  onClick={() => setIsDarkMode(!isDarkMode)}
                  style={{
                    background: isDarkMode ? theme.buttonBackground : theme.inputBackground,
                    border: "none",
                    borderRadius: "20px",
                    width: "40px",
                    height: "24px",
                    position: "relative",
                    cursor: "pointer",
                    padding: "0",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      top: "2px",
                      left: isDarkMode ? "20px" : "2px",
                      width: "20px",
                      height: "20px",
                      backgroundColor: theme.buttonText,
                      borderRadius: "50%",
                      transition: "left 0.3s ease",
                    }}
                  />
                </button>
              </div>
            </div>

            {/* Account Settings */}
            <div style={{ marginBottom: "1.5rem" }}>
              <h3 style={{ margin: "0 0 1rem 0", fontSize: "1rem" }}>Account</h3>
              <button
                onClick={() => {
                  setShowEditProfileModal(true);
                  setShowSettingsModal(false);
                }}
                style={{
                  width: "100%",
                  padding: "0.75rem",
                  marginBottom: "0.5rem",
                  background: "none",
                  border: `1px solid ${theme.border}`,
                  borderRadius: "8px",
                  color: theme.text,
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                Edit Profile
              </button>
              <button
                onClick={handleSignOut}
                style={{
                  width: "100%",
                  padding: "0.75rem",
                  marginTop: "0.5rem",
                  background: "none",
                  border: `1px solid ${theme.border}`,
                  borderRadius: "8px",
                  color: "#ff4444",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                Sign Out
              </button>
            </div>

            <button
              onClick={() => setShowSettingsModal(false)}
              style={{
                width: "100%",
                padding: "0.75rem",
                background: theme.buttonBackground,
                border: "none",
                borderRadius: "8px",
                color: theme.buttonText,
                cursor: "pointer",
                fontWeight: "500",
              }}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Login Prompt Modal */}
      {showLoginPrompt && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: theme.modalBackground,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 2000,
          }}
          onClick={() => setShowLoginPrompt(false)}
        >
          <div
            style={{
              backgroundColor: theme.cardBackground,
              borderRadius: "12px",
              padding: "2rem",
              width: "90%",
              maxWidth: "400px",
              textAlign: "center",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 style={{ marginBottom: "1rem", color: theme.text }}>Sign in to continue</h2>
            <p style={{ marginBottom: "2rem", color: theme.secondaryText }}>
              Sign in to save pins, like content, and interact with other users.
            </p>
            <button
              onClick={handleGoogleSignIn}
              style={{
                width: "100%",
                padding: "0.75rem",
                background: theme.buttonBackground,
                border: "none",
                borderRadius: "8px",
                color: theme.buttonText,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "0.5rem",
                marginBottom: "1rem",
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/>
                <path d="M12 6v6l4 2"/>
              </svg>
              Sign in with Google
            </button>
            <button
              onClick={() => setShowLoginPrompt(false)}
              style={{
                width: "100%",
                padding: "0.75rem",
                background: "none",
                border: `1px solid ${theme.border}`,
                borderRadius: "8px",
                color: theme.text,
                cursor: "pointer",
              }}
            >
              Maybe later
            </button>
          </div>
        </div>
      )}

      {/* Floating Action Buttons */}
      {user && (
        <div style={{
          position: "fixed",
          bottom: "2rem",
          right: "2rem",
          display: "flex",
          flexDirection: "column",
          gap: "1rem",
          zIndex: 1000,
        }}>
          {/* Settings Button */}
          <button
            onClick={() => setShowSettingsModal(true)}
            style={{
              background: theme.cardBackground,
              borderRadius: "50%",
              width: "48px",
              height: "48px",
              border: "none",
              color: theme.text,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
              transition: "all 0.3s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = "scale(1.1)";
              e.currentTarget.style.boxShadow = "0 6px 16px rgba(0,0,0,0.2)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "scale(1)";
              e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.15)";
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
          </button>

          {/* Create Button */}
          <button
            onClick={() => setShowUploadModal(true)}
            style={{
              background: theme.buttonBackground,
              borderRadius: "50%",
              width: "56px",
              height: "56px",
              border: "none",
              color: theme.buttonText,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
              transition: "all 0.3s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = "scale(1.1)";
              e.currentTarget.style.boxShadow = "0 6px 16px rgba(0,0,0,0.2)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "scale(1)";
              e.currentTarget.style.boxShadow = "0 4px 12px rgba(0,0,0,0.15)";
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 5v14M5 12h14"/>
            </svg>
          </button>
        </div>
      )}

      {/* Main Content */}
      <main style={{ marginTop: "80px", padding: "1rem" }}>
        {isLoading ? (
          <div style={{ 
            display: "flex", 
            justifyContent: "center", 
            alignItems: "center", 
            minHeight: "200px" 
          }}>
            <div style={{
              width: "40px",
              height: "40px",
              border: `4px solid ${theme.inputBackground}`,
              borderTop: `4px solid ${theme.buttonBackground}`,
              borderRadius: "50%",
              animation: "spin 1s linear infinite"
            }} />
          </div>
        ) : displayEntries.length === 0 ? (
          <div style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            minHeight: "300px",
            color: theme.secondaryText,
            gap: "1rem",
          }}>
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke={theme.secondaryText} strokeWidth="1.5">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
              <circle cx="8.5" cy="8.5" r="1.5"/>
              <polyline points="21 15 16 10 5 21"/>
            </svg>
            <p style={{ fontSize: "1.1rem", margin: 0 }}>
              {currentView === 'saved' ? 'No saved pins yet. Save some pins to see them here!' : 'No photos to display.'}
            </p>
          </div>
        ) : (
          <Masonry
            breakpointCols={breakpointColumnsObj}
            className="masonry-grid"
            columnClassName="masonry-grid_column"
          >
            {displayEntries.map((entry, index) => (
              <div
                key={entry.id}
                ref={index === displayEntries.length - 1 ? lastEntryRef : null}
                style={{
                  marginBottom: "16px",
                  borderRadius: "16px",
                  overflow: "hidden",
                  backgroundColor: theme.cardBackground,
                  transition: "transform 0.2s ease, box-shadow 0.2s ease",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.1)",
                  cursor: "pointer",
                }}
                onClick={() => setSelectedEntry(entry)}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "scale(1.02)";
                  e.currentTarget.style.boxShadow = "0 4px 8px rgba(0,0,0,0.1)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "scale(1)";
                  e.currentTarget.style.boxShadow = "0 1px 2px rgba(0,0,0,0.1)";
                }}
              >
                <div style={{ position: "relative" }}>
                  <img
                    src={entry.media}
                    alt={entry.title}
                    style={{
                      width: "100%",
                      height: "auto",
                      display: "block",
                      objectFit: "cover",
                    }}
                    onLoad={() => {
                      setLoadedImages(prev => new Set([...prev, entry.id]));
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: "linear-gradient(to bottom, rgba(0,0,0,0) 0%, rgba(0,0,0,0.4) 100%)",
                      opacity: 0,
                      transition: "opacity 0.2s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.opacity = 1;
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.opacity = 0;
                    }}
                  >
                    {/* Pin Actions */}
                    <div
                      style={{
                        position: "absolute",
                        bottom: "12px",
                        right: "12px",
                        display: "flex",
                        gap: "8px",
                      }}
                    >
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLikePin(entry.id);
                        }}
                        style={{
                          background: "rgba(255, 255, 255, 0.9)",
                          border: "none",
                          borderRadius: "50%",
                          width: "32px",
                          height: "32px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          color: likedPins.has(entry.id) ? "#e60023" : "#666",
                          transition: "transform 0.2s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.transform = "scale(1.1)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = "scale(1)";
                        }}
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill={likedPins.has(entry.id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                        </svg>
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSavePin(entry.id);
                        }}
                        style={{
                          background: "rgba(255, 255, 255, 0.9)",
                          border: "none",
                          borderRadius: "50%",
                          width: "32px",
                          height: "32px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          cursor: "pointer",
                          color: savedPins.has(entry.id) ? "#e60023" : "#666",
                          transition: "transform 0.2s ease",
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.transform = "scale(1.1)";
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = "scale(1)";
                        }}
                      >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill={savedPins.has(entry.id) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                          <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
                <div
                  style={{
                    padding: "12px",
                    backgroundColor: theme.cardBackground,
                  }}
                >
                  <h3 style={{
                    margin: 0,
                    fontSize: "1rem",
                    fontWeight: "500",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                    color: theme.text,
                  }}>
                    {entry.title}
                  </h3>
                  <p style={{
                    margin: "4px 0 0",
                    fontSize: "0.875rem",
                    color: theme.secondaryText,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                  }}>
                    {entry.description}
                  </p>
                  {entry.user && (
                    <div style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      marginTop: "8px",
                    }}>
                      <img
                        src={entry.user.profileImage}
                        alt={entry.user.name}
                        style={{
                          width: "24px",
                          height: "24px",
                          borderRadius: "50%",
                          objectFit: "cover",
                        }}
                      />
                      <span style={{
                        fontSize: "0.875rem",
                        color: theme.secondaryText,
                      }}>
                        {entry.user.name}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </Masonry>
        )}
      </main>

      {/* Full screen modal for image view */}
      {sidePanelEntry && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: theme.modalBackground,
            zIndex: 3000,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: window.innerWidth <= 500 ? "0.5rem" : "2rem",
          }}
          onClick={() => setSidePanelEntry(null)}
        >
          <div
            style={{
              position: "relative",
              maxWidth: "90vw",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: window.innerWidth <= 500 ? "column" : "row",
              gap: window.innerWidth <= 500 ? "1rem" : "2rem",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Main image */}
            <div style={{ 
              flex: "1", 
              position: "relative",
              maxHeight: window.innerWidth <= 500 ? "50vh" : "90vh"
            }}>
              <img
                src={sidePanelEntry.highResMedia || sidePanelEntry.media}
                alt={sidePanelEntry.title}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  borderRadius: "8px",
                }}
              />
            </div>

            {/* Side panel */}
            <div
              style={{
                width: window.innerWidth <= 500 ? "100%" : "320px",
                backgroundColor: theme.sidePanelBackground,
                borderRadius: "8px",
                padding: window.innerWidth <= 500 ? "1rem" : "1.5rem",
                display: "flex",
                flexDirection: "column",
                gap: window.innerWidth <= 500 ? "1rem" : "1.5rem",
                maxHeight: window.innerWidth <= 500 ? "40vh" : "90vh",
                overflowY: "auto",
                color: theme.text,
              }}
            >
              {/* Close button */}
              <button
                onClick={() => setSidePanelEntry(null)}
                style={{
                  position: "absolute",
                  top: "1rem",
                  right: "1rem",
                  background: "none",
                  border: "none",
                  color: "white",
                  fontSize: "1.5rem",
                  cursor: "pointer",
                  padding: "0.5rem",
                  zIndex: 1,
                }}
              >
                ×
              </button>

              {/* User info */}
              <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
                <img
                  src={sidePanelEntry.user.profileImage}
                  alt={sidePanelEntry.user.name}
                  style={{
                    width: "48px",
                    height: "48px",
                    borderRadius: "50%",
                  }}
                />
                <div>
                  <div style={{ fontWeight: 600, fontSize: "1.1rem" }}>
                    {sidePanelEntry.user.name}
                  </div>
                  <div style={{ color: "#666", fontSize: "0.9rem" }}>
                    @{sidePanelEntry.user.username}
                  </div>
                </div>
              </div>

              {/* Image info */}
              <div>
                <h2 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 600, marginBottom: "0.5rem" }}>
                  {sidePanelEntry.title}
                </h2>
                <p style={{ color: "#666", fontSize: "0.9rem", margin: 0 }}>
                  {new Date(sidePanelEntry.date).toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                  })}
                </p>
              </div>

              {/* Stats */}
              <div style={{ display: "flex", gap: "2rem", color: "#666", fontSize: "0.9rem" }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: "1.1rem" }}>{sidePanelEntry.likes}</div>
                  <div>Likes</div>
                </div>
                <div>
                  <div style={{ fontWeight: 600, fontSize: "1.1rem" }}>{sidePanelEntry.downloads}</div>
                  <div>Downloads</div>
                </div>
              </div>

              {/* Action buttons */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                <button
                  style={{
                    width: "100%",
                    padding: "0.75rem",
                    borderRadius: "4px",
                    border: "none",
                    background: "#3cb46e",
                    color: "white",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    fontWeight: "600",
                    fontSize: "0.9rem",
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="7 10 12 15 17 10"></polyline>
                    <line x1="12" y1="15" x2="12" y2="3"></line>
                  </svg>
                  Download
                </button>
                <button
                  style={{
                    width: "100%",
                    padding: "0.75rem",
                    borderRadius: "4px",
                    border: "1px solid #d1d1d1",
                    background: "white",
                    color: "#333",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                    fontWeight: "600",
                    fontSize: "0.9rem",
                  }}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="18" cy="5" r="3"></circle>
                    <circle cx="6" cy="12" r="3"></circle>
                    <circle cx="18" cy="19" r="3"></circle>
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                  </svg>
                  Share
                </button>
              </div>

              {/* Tags */}
              <div>
                <div style={{ fontWeight: 600, marginBottom: "0.5rem" }}>Tags</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                  {["nature", "landscape", "photography", "beautiful", "travel"].map((tag) => (
                    <span
                      key={tag}
                      style={{
                        padding: "0.25rem 0.75rem",
                        backgroundColor: "#f5f5f5",
                        borderRadius: "4px",
                        fontSize: "0.9rem",
                        color: "#666",
                      }}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Comments Section */}
              <div style={{ marginTop: '1rem' }}>
                <h3 style={{ marginBottom: '0.5rem' }}>Comments</h3>
                <div style={{ maxHeight: '200px', overflowY: 'auto' }}>
                  {(comments[sidePanelEntry.id] || []).map((comment) => (
                    <div
                      key={comment.id}
                      style={{
                        padding: '0.5rem',
                        borderBottom: `1px solid ${theme.border}`,
                      }}
                    >
                      <div style={{ fontWeight: '500' }}>{comment.userEmail}</div>
                      <div>{comment.text}</div>
                      <div style={{ fontSize: '0.8rem', color: theme.secondaryText }}>
                        {new Date(comment.timestamp?.toDate()).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
                
                {/* Comment Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const commentText = e.target.comment.value;
                    handleAddComment(sidePanelEntry.id, commentText);
                    e.target.reset();
                  }}
                  style={{ marginTop: '1rem' }}
                >
                  <input
                    type="text"
                    name="comment"
                    placeholder="Add a comment..."
                    style={{
                      width: '100%',
                      padding: '0.5rem',
                      borderRadius: '0.5rem',
                      border: 'none',
                      backgroundColor: theme.inputBackground,
                      color: theme.text,
                    }}
                  />
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {showUploadModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: theme.modalBackground,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 2000,
          }}
        >
          <div
            style={{
              backgroundColor: theme.cardBackground,
              borderRadius: "1rem",
              padding: "2rem",
              width: "90%",
              maxWidth: "500px",
            }}
          >
            <h2 style={{ marginBottom: "1rem" }}>Create Pin</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.target);
                const pinData = {
                  title: formData.get('title'),
                  description: formData.get('description'),
                  tags: formData.get('tags').split(',').map(tag => tag.trim()),
                };
                const imageFile = formData.get('image');
                await handleCreatePin(pinData, imageFile);
              }}
            >
              <input
                type="file"
                name="image"
                accept="image/*"
                required
                style={{
                  width: "100%",
                  marginBottom: "1rem",
                  padding: "0.5rem",
                  borderRadius: "0.5rem",
                  border: `1px solid ${theme.border}`,
                }}
              />
              {uploading && (
                <div style={{ marginBottom: "1rem" }}>
                  <div
                    style={{
                      width: "100%",
                      height: "4px",
                      backgroundColor: theme.inputBackground,
                      borderRadius: "2px",
                    }}
                  >
                    <div
                      style={{
                        width: `${uploadProgress}%`,
                        height: "100%",
                        backgroundColor: theme.buttonBackground,
                        borderRadius: "2px",
                        transition: "width 0.3s ease",
                      }}
                    />
                  </div>
                  <div style={{ textAlign: "center", marginTop: "0.5rem" }}>
                    Uploading... {Math.round(uploadProgress)}%
                  </div>
                </div>
              )}
              <input
                type="text"
                name="title"
                placeholder="Title"
                required
                style={{
                  width: "100%",
                  marginBottom: "1rem",
                  padding: "0.5rem",
                  borderRadius: "0.5rem",
                  border: `1px solid ${theme.border}`,
                  backgroundColor: theme.inputBackground,
                  color: theme.text,
                }}
              />
              <textarea
                name="description"
                placeholder="Description"
                style={{
                  width: "100%",
                  marginBottom: "1rem",
                  padding: "0.5rem",
                  borderRadius: "0.5rem",
                  border: `1px solid ${theme.border}`,
                  backgroundColor: theme.inputBackground,
                  color: theme.text,
                  minHeight: "100px",
                }}
              />
              <input
                type="text"
                name="tags"
                placeholder="Tags (comma-separated)"
                style={{
                  width: "100%",
                  marginBottom: "1rem",
                  padding: "0.5rem",
                  borderRadius: "0.5rem",
                  border: `1px solid ${theme.border}`,
                  backgroundColor: theme.inputBackground,
                  color: theme.text,
                }}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "1rem" }}>
                <button
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                  style={{
                    padding: "0.5rem 1rem",
                    borderRadius: "0.5rem",
                    border: `1px solid ${theme.border}`,
                    backgroundColor: "transparent",
                    color: theme.text,
                    cursor: "pointer",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "0.5rem 1rem",
                    borderRadius: "0.5rem",
                    border: "none",
                    backgroundColor: theme.buttonBackground,
                    color: theme.buttonText,
                    cursor: "pointer",
                  }}
                >
                  Create Pin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Loading animation overlay */}
      {isLoading && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: theme.loadingBackground,
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            zIndex: 9999,
            pointerEvents: "auto",
          }}
        >
          <video
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: "100vw",
              height: "100vh",
              objectFit: "cover",
              zIndex: 10000,
              backgroundColor: "#18181b",
            }}
            src="/loading-animation.mp4"
            type="video/mp4"
          >
            Sorry, your browser does not support the video tag.
          </video>
        </div>
      )}

      {/* Mobile Menu Button */}
      <button
        onClick={() => setShowMobileMenu(!showMobileMenu)}
        style={{
          display: window.innerWidth <= 768 ? "flex" : "none",
          background: "none",
          border: "none",
          color: theme.text,
          cursor: "pointer",
          padding: "0.5rem",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 12h18M3 6h18M3 18h18"/>
        </svg>
      </button>

      {/* Mobile Menu */}
      {showMobileMenu && (
        <div
          style={{
            position: "fixed",
            top: "64px",
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: theme.background,
            zIndex: 999,
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <button
            onClick={() => {
              setCurrentView('home');
              setShowMobileMenu(false);
            }}
            style={{
              background: "none",
              border: "none",
              color: currentView === 'home' ? theme.buttonBackground : theme.text,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              fontSize: "1rem",
              fontWeight: "500",
              padding: "0.75rem",
              borderRadius: "8px",
              width: "100%",
              textAlign: "left",
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
              <polyline points="9 22 9 12 15 12 15 22"/>
            </svg>
            Home
          </button>
          <button
            onClick={() => {
              setCurrentView('saved');
              setShowMobileMenu(false);
            }}
            style={{
              background: "none",
              border: "none",
              color: currentView === 'saved' ? theme.buttonBackground : theme.text,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              fontSize: "1rem",
              fontWeight: "500",
              padding: "0.75rem",
              borderRadius: "8px",
              width: "100%",
              textAlign: "left",
            }}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
            </svg>
            Saved
          </button>
          {user && (
            <>
              <button
                onClick={() => {
                  setShowEditProfileModal(true);
                  setShowMobileMenu(false);
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: theme.text,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  fontSize: "1rem",
                  fontWeight: "500",
                  padding: "0.75rem",
                  borderRadius: "8px",
                  width: "100%",
                  textAlign: "left",
                }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 14.66V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5.34"/>
                  <polygon points="18 2 22 6 12 16 8 16 8 12 18 2"/>
                </svg>
                Edit Profile
              </button>
              <button
                onClick={() => {
                  setShowSettingsModal(true);
                  setShowMobileMenu(false);
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: theme.text,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  fontSize: "1rem",
                  fontWeight: "500",
                  padding: "0.75rem",
                  borderRadius: "8px",
                  width: "100%",
                  textAlign: "left",
                }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="3"/>
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
                </svg>
                Settings
              </button>
              <button
                onClick={() => {
                  handleSignOut();
                  setShowMobileMenu(false);
                }}
                style={{
                  background: "none",
                  border: "none",
                  color: "#ff4444",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  fontSize: "1rem",
                  fontWeight: "500",
                  padding: "0.75rem",
                  borderRadius: "8px",
                  width: "100%",
                  textAlign: "left",
                }}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                  <polyline points="16 17 21 12 16 7"/>
                  <line x1="21" y1="12" x2="9" y2="12"/>
                </svg>
                Sign Out
              </button>
            </>
          )}
        </div>
      )}

      <style>
        {`
          @keyframes shimmer {
            0% { background-position: -200% 0; }
            100% { background-position: 200% 0; }
          }
          .my-masonry-grid {
            display: flex;
            width: auto;
          }
          .my-masonry-grid_column {
            padding-left: 8px;
            background-clip: padding-box;
          }
          .my-masonry-grid_column > div {
            margin-bottom: 16px;
          }
        `}
      </style>
    </div>
  );
};

export default App;
