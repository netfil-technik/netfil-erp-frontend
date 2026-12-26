import { apiSlice } from '../api/apiSlice';

/**
 * Quotation Register & Reminders RTK Query API Slice.
 * Preserves server-side pagination, filters, sorting, and reminders summary caching.
 */
export const quotationsApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    getQuotations: builder.query({
      query: (params = {}) => ({
        url: '/quotations',
        method: 'get',
        params,
      }),
      providesTags: (result) =>
        result?.quotations
          ? [
              ...result.quotations.map(({ _id }) => ({ type: 'Quotations', id: _id })),
              { type: 'Quotations', id: 'LIST' },
            ]
          : [{ type: 'Quotations', id: 'LIST' }],
    }),
    getQuotationById: builder.query({
      query: (id) => ({
        url: `/quotations/${id}`,
        method: 'get',
      }),
      providesTags: (result, error, id) => [{ type: 'Quotations', id }],
    }),
    getQuotationSuggestions: builder.query({
      query: (arg = {}) => {
        const {
          customerId,
          itemId,
          matchType,
          cmh,
          ahuCmh,
          ahuType,
          constructionType,
          ahuConstructionType,
        } = arg || {};
        const params = {};
        if (customerId) params.customerId = customerId;
        if (itemId) params.itemId = itemId;
        if (matchType) params.matchType = matchType;
        if (ahuCmh !== undefined && ahuCmh !== null && ahuCmh !== '') params.ahuCmh = ahuCmh;
        if (cmh !== undefined && cmh !== null && cmh !== '') params.cmh = cmh;
        if (ahuType) params.ahuType = ahuType;
        if (ahuConstructionType) params.ahuConstructionType = ahuConstructionType;
        if (constructionType) params.constructionType = constructionType;
        return {
          url: '/quotations/suggestions',
          method: 'get',
          params,
        };
      },
      providesTags: (result, error, arg = {}) => {
        const {
          customerId,
          itemId,
          matchType,
          ahuCmh,
          cmh,
          ahuType,
          ahuConstructionType,
          constructionType,
        } = arg || {};
        if (String(matchType || '').toUpperCase() === 'AHU') {
          return [{
            type: 'Quotations',
            id: `AHU_SUGGESTION_${customerId}_${ahuCmh ?? cmh}_${ahuType}_${ahuConstructionType ?? constructionType}`,
          }];
        }
        return [{ type: 'Quotations', id: `SUGGESTION_${customerId}_${itemId}` }];
      },
    }),
    getQuotationRemindersSummary: builder.query({
      query: () => ({
        url: '/quotations/reminders/summary',
        method: 'get',
      }),
      providesTags: [{ type: 'Quotations', id: 'REMINDERS_SUMMARY' }],
    }),
    createQuotation: builder.mutation({
      query: (quotationData) => ({
        url: '/quotations',
        method: 'post',
        data: quotationData,
      }),
      invalidatesTags: (result, error, arg) => {
        const tags = [
          { type: 'Quotations', id: 'LIST' },
          { type: 'Quotations', id: 'REMINDERS_SUMMARY' },
          { type: 'Requirements', id: 'LIST' },
          { type: 'EmployeeTracking', id: 'SUMMARY' },
        ];
        const reqId = arg?.requirement || result?.quotation?.requirement?._id || result?.quotation?.requirement;
        if (reqId) tags.push({ type: 'Requirements', id: reqId });
        const pId = arg?.parentQuotation || result?.quotation?.parentQuotation?._id || result?.quotation?.parentQuotation;
        if (pId) tags.push({ type: 'Quotations', id: pId });
        return tags;
      },
    }),
    updateQuotation: builder.mutation({
      query: ({ id, data }) => ({
        url: `/quotations/${id}`,
        method: 'put',
        data,
      }),
      invalidatesTags: (result, error, { id, data }) => {
        const tags = [
          { type: 'Quotations', id },
          { type: 'Quotations', id: 'LIST' },
          { type: 'Quotations', id: 'REMINDERS_SUMMARY' },
          { type: 'Requirements', id: 'LIST' },
          { type: 'EmployeeTracking', id: 'SUMMARY' },
        ];
        const reqId = data?.requirement || result?.quotation?.requirement?._id || result?.quotation?.requirement;
        if (reqId) tags.push({ type: 'Requirements', id: reqId });
        const pId = data?.parentQuotation || result?.quotation?.parentQuotation?._id || result?.quotation?.parentQuotation;
        if (pId) tags.push({ type: 'Quotations', id: pId });
        return tags;
      },
    }),
    updateQuotationStatus: builder.mutation({
      query: ({ id, status }) => ({
        url: `/quotations/${id}/status`,
        method: 'patch',
        data: { status },
      }),
      invalidatesTags: (result, error, { id }) => {
        const tags = [
          { type: 'Quotations', id },
          { type: 'Quotations', id: 'LIST' },
          { type: 'Quotations', id: 'REMINDERS_SUMMARY' },
          { type: 'Requirements', id: 'LIST' },
          { type: 'EmployeeTracking', id: 'SUMMARY' },
        ];
        const reqId = result?.quotation?.requirement?._id || result?.quotation?.requirement;
        if (reqId) tags.push({ type: 'Requirements', id: reqId });
        return tags;
      },
    }),
    releaseQuotation: builder.mutation({
      query: (id) => ({
        url: `/quotations/${id}/release`,
        method: 'patch',
      }),
      invalidatesTags: (result, error, id) => {
        const tags = [
          { type: 'Quotations', id },
          { type: 'Quotations', id: 'LIST' },
          { type: 'Quotations', id: 'REMINDERS_SUMMARY' },
          { type: 'Requirements', id: 'LIST' },
          { type: 'EmployeeTracking', id: 'SUMMARY' },
        ];
        const reqId = result?.quotation?.requirement?._id || result?.quotation?.requirement;
        if (reqId) tags.push({ type: 'Requirements', id: reqId });
        return tags;
      },
    }),
    markQuotationLost: builder.mutation({
      query: ({ id, data }) => ({
        url: `/quotations/${id}/mark-lost`,
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, { id }) => {
        const tags = [
          { type: 'Quotations', id },
          { type: 'Quotations', id: 'LIST' },
          { type: 'Quotations', id: 'REMINDERS_SUMMARY' },
          { type: 'Requirements', id: 'LIST' },
          { type: 'EmployeeTracking', id: 'SUMMARY' },
        ];
        const reqId = result?.quotation?.requirement?._id || result?.quotation?.requirement;
        if (reqId) tags.push({ type: 'Requirements', id: reqId });
        return tags;
      },
    }),
    addQuotationFollowUp: builder.mutation({
      query: ({ id, data }) => ({
        url: `/quotations/${id}/follow-up`,
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Quotations', id },
        { type: 'Quotations', id: 'LIST' },
        { type: 'Quotations', id: 'REMINDERS_SUMMARY' },
      ],
    }),
    dismissQuotationReminder: builder.mutation({
      query: (reminderId) => ({
        url: `/quotations/reminders/${reminderId}/dismiss`,
        method: 'patch',
      }),
      invalidatesTags: [{ type: 'Quotations', id: 'REMINDERS_SUMMARY' }],
    }),
    syncQuotationReminders: builder.mutation({
      query: () => ({
        url: '/quotations/reminders/sync',
        method: 'post',
      }),
      invalidatesTags: [{ type: 'Quotations', id: 'REMINDERS_SUMMARY' }],
    }),
    getQuotationReferences: builder.query({
      query: (id) => ({
        url: `/quotations/${id}/references`,
        method: 'get',
      }),
      providesTags: (result, error, id) => [{ type: 'Quotations', id: `REF_${id}` }],
    }),
    getQuotationAmendments: builder.query({
      query: (id) => ({
        url: `/quotations/${id}/amendments`,
        method: 'get',
      }),
      providesTags: (result, error, id) => [{ type: 'Quotations', id: `AMEND_${id}` }],
    }),
    getQuotationAmendmentById: builder.query({
      query: ({ id, amendmentId }) => ({
        url: `/quotations/${id}/amendments/${amendmentId}`,
        method: 'get',
      }),
      providesTags: (result, error, { id, amendmentId }) => [{ type: 'Quotations', id: `AMEND_${id}_${amendmentId}` }],
    }),
    createQuotationAmendment: builder.mutation({
      query: ({ id, data }) => ({
        url: `/quotations/${id}/amendments`,
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Quotations', id },
        { type: 'Quotations', id: 'LIST' },
        { type: 'Quotations', id: `AMEND_${id}` },
        { type: 'Quotations', id: 'REMINDERS_SUMMARY' },
        { type: 'Requirements', id: 'LIST' },
      ],
    }),
    addQuotationItem: builder.mutation({
      query: ({ id, data }) => ({
        url: `/quotations/${id}/items`,
        method: 'post',
        data,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Quotations', id },
        { type: 'Quotations', id: 'LIST' },
      ],
    }),
    updateQuotationItem: builder.mutation({
      query: ({ id, itemId, data }) => ({
        url: `/quotations/${id}/items/${itemId}`,
        method: 'put',
        data,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Quotations', id },
        { type: 'Quotations', id: 'LIST' },
      ],
    }),
    deleteQuotationItem: builder.mutation({
      query: ({ id, itemId }) => ({
        url: `/quotations/${id}/items/${itemId}`,
        method: 'delete',
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: 'Quotations', id },
        { type: 'Quotations', id: 'LIST' },
      ],
    }),
  }),
});

export const {
  useGetQuotationsQuery,
  useLazyGetQuotationsQuery,
  useGetQuotationByIdQuery,
  useLazyGetQuotationByIdQuery,
  useGetQuotationSuggestionsQuery,
  useGetQuotationRemindersSummaryQuery,
  useGetQuotationReferencesQuery,
  useGetQuotationAmendmentsQuery,
  useGetQuotationAmendmentByIdQuery,
  useCreateQuotationMutation,
  useUpdateQuotationMutation,
  useUpdateQuotationStatusMutation,
  useReleaseQuotationMutation,
  useMarkQuotationLostMutation,
  useAddQuotationFollowUpMutation,
  useDismissQuotationReminderMutation,
  useSyncQuotationRemindersMutation,
  useCreateQuotationAmendmentMutation,
  useAddQuotationItemMutation,
  useUpdateQuotationItemMutation,
  useDeleteQuotationItemMutation,
} = quotationsApi;


