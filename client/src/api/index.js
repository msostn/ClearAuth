// All server calls live here, one function per endpoint. Components never call axios directly.
// Names match the Figma Make prompt's mock API so generated UI can be swapped onto the real backend.
import { http } from './client';

const data = (promise) => promise.then((res) => res.data);

// Auth
export const login = (email, password) => data(http.post('/auth/login', { email, password }));
export const getMe = () => data(http.get('/auth/me'));

// Catalog & patients
export const getServices = () => data(http.get('/catalog/services'));
export const getDenialReasons = () => data(http.get('/catalog/denial-reasons'));
export const searchPatients = (search = '') => data(http.get('/patients', { params: { search } }));

// Requests
export const listRequests = (filters = {}) => data(http.get('/requests', { params: filters }));
export const getRequest = (id) => data(http.get(`/requests/${id}`));
export const getRequestEvents = (id) => data(http.get(`/requests/${id}/events`));
export const createRequest = (body) => data(http.post('/requests', body));
export const updateRequest = (id, body) => data(http.patch(`/requests/${id}`, body));
export const submitRequest = (id, idempotencyKey) =>
  data(http.post(`/requests/${id}/submit`, null, { headers: { 'Idempotency-Key': idempotencyKey } }));
export const claimRequest = (id) => data(http.post(`/requests/${id}/claim`));
export const decideRequest = (id, body) => data(http.post(`/requests/${id}/decision`, body));
export const respondToInfo = (id, body) => data(http.post(`/requests/${id}/respond`, body));
export const requestP2P = (id, body) => data(http.post(`/requests/${id}/p2p`, body));
export const recordP2POutcome = (id, body) => data(http.post(`/requests/${id}/p2p/outcome`, body));
export const withdrawRequest = (id) => data(http.post(`/requests/${id}/withdraw`));
export const fileAppeal = (id) => data(http.post(`/requests/${id}/appeal`));

// Hospital admin
export const getHospitalDashboard = () => data(http.get('/dashboard/hospital'));
export const getHospitalDoctors = () => data(http.get('/hospital/doctors'));
export const createDoctor = (body) => data(http.post('/hospital/doctors', body));
