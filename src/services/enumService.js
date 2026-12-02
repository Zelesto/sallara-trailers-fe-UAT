import api from './api';

const readArray = (response, description) => {
  const data = response.data?.data ?? response.data;
  if (!Array.isArray(data)) {
    throw new Error(`The ${description} service returned an invalid response.`);
  }
  return data;
};

const readObject = (response, description) => {
  const data = response.data?.data ?? response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`The ${description} service returned an invalid response.`);
  }
  return data;
};

export const enumService = {
  async getEnums(moduleName, category, includeInactive = false) {
    const response = await api.get(
      `/enums/${encodeURIComponent(moduleName)}/${encodeURIComponent(category)}`,
      { params: includeInactive ? { includeInactive: true } : undefined }
    );
    return readArray(response, 'enum');
  },

  async getEnumsByModule(moduleName) {
    const response = await api.get(`/enums/module/${encodeURIComponent(moduleName)}`);
    return readObject(response, 'enum');
  },

  async getModules() {
    const response = await api.get('/enums/modules');
    return readArray(response, 'enum module');
  },

  async getEnumTypes() {
    const response = await api.get('/enums/types');
    return readArray(response, 'enum type');
  },

  async createEnum(enumData) {
    return api.post('/enums', enumData);
  },

  async updateEnum(id, enumData) {
    return api.put(`/enums/${id}`, enumData);
  },

  async deleteEnum(id) {
    return api.delete(`/enums/${id}`);
  },

  async toggleEnumStatus(id) {
    return api.patch(`/enums/${id}/toggle`);
  },
};

export default enumService;
