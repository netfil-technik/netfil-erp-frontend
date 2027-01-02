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
    getEmployeeSalesOrders: builder.query({
      query: ({ employeeId, ...params }) => ({
        url: `/employee-tracking/${employeeId}/sales-orders`,
        method: 'get',
        params,
      }),
      providesTags: (result, error, { employeeId }) => [
        { type: 'EmployeeTracking', id: `SALES_ORDERS_${employeeId}` },
      ],
    }),
  }),
});

export const {
  useGetEmployeeTrackingSummaryQuery,
  useGetEmployeeSalesOrdersQuery,
  useLazyGetEmployeeSalesOrdersQuery,
} = employeeTrackingApi;
