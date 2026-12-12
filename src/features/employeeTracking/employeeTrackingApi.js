import { apiSlice } from '../api/apiSlice';

/**
 * Employee Tracking RTK Query API Slice.
 * Consumes server-aggregated Commercial & Sales Enquiry performance metrics per employee.
 */
export const employeeTrackingApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    getEmployeeTrackingSummary: builder.query({
      query: (params = {}) => ({
        url: '/employee-tracking',
        method: 'get',
        params,
      }),
      providesTags: [{ type: 'EmployeeTracking', id: 'SUMMARY' }],
    }),
  }),
});

export const {
  useGetEmployeeTrackingSummaryQuery,
} = employeeTrackingApi;
