export function accountVideos(api,state) {
  const base=state?.status==="member"&&Array.isArray(state.library)?state.library:api.publicLibrary||[];
  const shared=state?.user?.uid&&state.user.uid===api.user?.uid?api.sharedVideos||[]:[];
  return [...new Map([...base,...shared].map(row=>[row.id,row])).values()];
}
