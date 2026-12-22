import { apiSlice } from '../api/apiSlice';

/**
 * Centralized Certificates RTK Query API Slice.
 * Supports Phase 1 Pre-Test Certificate & extensible future certificate types.
 */
export const certificatesApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    getCertificateTypes: builder.query({
      query: () => ({
        url: '/certificates/types',
        method: 'get',
      }),
      providesTags: [{ type: 'Certificates', id: 'TYPES' }],
    }),
    getEligibleCertificateItems: builder.query({
      query: (params = {}) => ({
        url: '/certificates/eligible-items',
        method: 'get',
        params,
      }),
      providesTags: [{ type: 'Certificates', id: 'ELIGIBLE_LIST' }],
    }),
    getWorkOrderCertificates: builder.query({
      query: (workOrderId) => ({
        url: `/certificates/work-order/${workOrderId}`,
        method: 'get',
      }),
      providesTags: (result, error, workOrderId) => [
        { type: 'Certificates', id: `WO_${workOrderId}` },
        { type: 'Certificates', id: 'LIST' },
      ],
    }),
    getCertificatePrefill: builder.query({
      query: ({ workOrderId, workOrderItemId, certificateType = 'PRE_TEST' }) => ({
        url: `/certificates/prefill/${workOrderId}/${workOrderItemId}`,
        method: 'get',
        params: { certificateType },
      }),
    }),
    getCertificates: builder.query({
      query: (params = {}) => ({
        url: '/certificates',
        method: 'get',
        params,
      }),
      providesTags: (result) =>
        result?.certificates
          ? [
              ...result.certificates.map(({ _id }) => ({ type: 'Certificates', id: _id })),
              { type: 'Certificates', id: 'LIST' },
            ]
          : [{ type: 'Certificates', id: 'LIST' }],
    }),
    getCertificateById: builder.query({
      query: (certificateId) => ({
        url: `/certificates/${certificateId}`,
        method: 'get',
      }),
      providesTags: (result, error, certificateId) => [{ type: 'Certificates', id: certificateId }],
    }),
    generateCertificate: builder.mutation({
      query: (data) => ({
        url: '/certificates',
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, arg) => [
        { type: 'Certificates', id: 'LIST' },
        { type: 'Certificates', id: 'ELIGIBLE_LIST' },
        ...(arg?.workOrderId ? [{ type: 'Certificates', id: `WO_${arg.workOrderId}` }] : []),
        { type: 'WorkOrders', id: 'LIST' },
      ],
    }),
    reissueCertificate: builder.mutation({
      query: ({ certificateId, workOrderId, ...data }) => ({
        url: `/certificates/${certificateId}/reissue`,
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, arg) => {
        const woId = arg?.workOrderId || result?.certificate?.workOrder?._id || result?.certificate?.workOrder;
        return [
          { type: 'Certificates', id: arg?.certificateId },
          { type: 'Certificates', id: 'LIST' },
          { type: 'Certificates', id: 'ELIGIBLE_LIST' },
          ...(woId ? [{ type: 'Certificates', id: `WO_${woId}` }] : []),
          { type: 'WorkOrders', id: 'LIST' },
        ];
      },
    }),
  }),
});

export const {
  useGetCertificateTypesQuery,
  useGetEligibleCertificateItemsQuery,
  useGetWorkOrderCertificatesQuery,
  useLazyGetCertificatePrefillQuery,
  useGetCertificatePrefillQuery,
  useGetCertificatesQuery,
  useGetCertificateByIdQuery,
  useGenerateCertificateMutation,
  useReissueCertificateMutation,
} = certificatesApi;
