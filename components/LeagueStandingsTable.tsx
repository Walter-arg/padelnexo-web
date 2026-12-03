"use client";

import { Shield } from "lucide-react";

export default function LeagueStandingsTable({ rows }: { rows: any[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" style={{minWidth: 540}}>
        <thead>
          <tr className="text-xs font-bold uppercase" style={{borderBottom:"2px solid #C9DCF5", color:"#5F7D72"}}>
            <th className="pl-5 pr-3 py-3 text-left w-8">#</th>
            <th className="px-2 py-3 text-left">Nombre</th>
            <th className="px-2 py-3 text-center w-12" style={{color:"#1F4F9E"}}>Pts</th>
            <th className="px-2 py-3 text-center w-10">R</th>
            <th className="px-2 py-3 text-center w-10">PJ</th>
            <th className="px-2 py-3 text-center w-10">PG</th>
            <th className="px-2 py-3 text-center w-10">PP</th>
            <th className="px-2 py-3 text-center w-10">SF</th>
            <th className="px-2 py-3 text-center w-10">SC</th>
            <th className="px-2 py-3 text-center w-12">DIF</th>
            <th className="pr-5 pl-2 py-3 text-center w-12">DG</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r,i)=>{
            const dif = (r.sf??0) - (r.sc2??0);
            const dg  = (r.gf??0) - (r.gc??0);
            const isFirst = i === 0;
            return (
              <tr
                key={r.id ?? i}
                style={{
                  borderBottom: "1px solid #EEF4FC",
                  background: isFirst ? "rgba(11,132,87,0.06)" : undefined,
                }}
              >
                <td className="pl-5 pr-3 py-3 text-xs font-black" style={{color:"#5F7D72"}}>{i+1}</td>
                <td className="px-2 py-3 font-semibold text-sm" style={{color: isFirst ? "#2F6FCF" : "#173A2E"}}>
                  {isFirst && <Shield size={11} className="inline mr-1.5" style={{color:"#2F6FCF"}}/>}
                  {r.nombre}
                </td>
                <td className="px-2 py-3 text-center font-black text-base" style={{color:"#1F4F9E"}}>{r.pts}</td>
                <td className="px-2 py-3 text-center text-xs font-semibold" style={{color: (r.reps??0)>0 ? "#D97706" : "#5F7D72"}}>
                  {r.reps ?? 0}
                </td>
                <td className="px-2 py-3 text-center text-xs" style={{color:"#5F7D72"}}>{r.pj}</td>
                <td className="px-2 py-3 text-center text-xs font-semibold" style={{color:"#2F6FCF"}}>{r.pg}</td>
                <td className="px-2 py-3 text-center text-xs" style={{color:"#E87070"}}>{r.pp}</td>
                <td className="px-2 py-3 text-center text-xs" style={{color:"#5F7D72"}}>{r.sf}</td>
                <td className="px-2 py-3 text-center text-xs" style={{color:"#5F7D72"}}>{r.sc2}</td>
                <td className="px-2 py-3 text-center text-xs font-semibold" style={{color: dif>0?"#2F6FCF":dif<0?"#E87070":"#5F7D72"}}>
                  {dif>0?`+${dif}`:dif}
                </td>
                <td className="pr-5 pl-2 py-3 text-center text-xs font-semibold" style={{color: dg>0?"#2F6FCF":dg<0?"#E87070":"#5F7D72"}}>
                  {dg>0?`+${dg}`:dg}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
