import { Chip, MenuItem, TextField } from "@mui/material";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { analysisPortfolio } from "../utils/routineAccess";

export function useAnalysisPortfolio() {
  const {user}=useAuth();
  const [params,setParams]=useSearchParams();
  const source=analysisPortfolio(user,params.get("carteira"));
  const key=JSON.stringify([user?.id,user?.role,user?.permissions,source.phase]);
  const picker=source.switchable ?
    <TextField select size="small" label="Carteira" value={source.phase} sx={{width:190,maxWidth:"100%",displayPrint:"none"}}
      onChange={event=>setParams({carteira:event.target.value==="implementation"?"implantacao":"producao"})}>
      <MenuItem value="implementation">Implantação</MenuItem>
      <MenuItem value="production">Produção</MenuItem>
    </TextField> : source.dedicated ? <Chip label={source.label} color="primary" variant="outlined"/> : null;
  return {...source,key,picker};
}
