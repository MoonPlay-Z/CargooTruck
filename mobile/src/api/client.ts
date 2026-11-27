import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

// URL base del backend. En Android emulator use 10.0.2.2, en iOS use localhost.
const API_URL = Constants.manifest?.extra?.apiUrl ?? 'http://10.0.2.2:3000/api';

export const api = axios.create({
  baseURL: API_URL,
  timeout: 12000,
  headers: {
    Accept: 'application/json',
  },
});

// Añade el JWT a cada petición si está almacenado.
api.interceptors.request.use(async config => {
  const token = await AsyncStorage.getItem('jwt');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
