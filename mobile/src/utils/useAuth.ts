import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '@/api/client';

export const useAuth = () => {
  const [isAuthenticated, setAuth] = useState(false);
  const [loading, setLoading] = useState(true);

  const verifyToken = async () => {
    const token = await AsyncStorage.getItem('jwt');
    if (!token) return false;
    try {
      await api.get('/auth/me'); // endpoint that returns user info
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    (async () => {
      const valid = await verifyToken();
      setAuth(valid);
      setLoading(false);
    })();
  }, []);

  const logout = async () => {
    await AsyncStorage.removeItem('jwt');
    setAuth(false);
  };

  return { isAuthenticated, loading, logout };
};
