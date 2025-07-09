import axios from 'axios';

const BASE_URL = 'https://awcloudapi.air-weigh.com/prod/';

export const api = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

export async function loginApi(username: string, password: string) {
  return api.post('login', { username: username.trim(), password });
}

export async function refreshTokenApi(refresh_token: string, username: string) {
  return api.post('login/refresh', { refresh_token, username });
}

export async function signUpApi(username: string, password: string, email: string) {
  return api.post('users/new', { username, password, email });
}
