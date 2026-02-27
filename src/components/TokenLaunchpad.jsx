import {
  createAssociatedTokenAccountInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMintInstruction,
  createMintToInstruction,
  ExtensionType,
  getAssociatedTokenAddressSync,
  getMintLen,
  TOKEN_2022_PROGRAM_ID,
  TYPE_SIZE,
  LENGTH_SIZE,
} from "@solana/spl-token";

import { pack, createInitializeInstruction } from "@solana/spl-token-metadata";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import { useState } from "react";
import axios from "axios";

const PINATA_JWT = import.meta.env.VITE_PINATA_JWT;

export function TokenLaunchpad() {
  const wallet = useWallet();
  const { connection } = useConnection();

  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("");
  const [file, setFile] = useState(null);
  const [supply, setSupply] = useState("");

  async function uploadImage(file) {
    const formData = new FormData();
    formData.append("file", file);

    const res = await axios.post(
      "https://api.pinata.cloud/pinning/pinFileToIPFS",
      formData,
      {
        headers: {
          Authorization: `Bearer ${PINATA_JWT}`,
          "Content-Type": "multipart/form-data",
        },
      }
    );

    return res.data.IpfsHash;
  }

  async function uploadMetadata(imageCID) {
    const metadata = {
      name,
      symbol,
      description: "Demo Token",
      image: `ipfs://${imageCID}`,
    };

    const res = await axios.post(
      "https://api.pinata.cloud/pinning/pinJSONToIPFS",
      metadata,
      {
        headers: {
          Authorization: `Bearer ${PINATA_JWT}`,
        },
      }
    );

    return res.data.IpfsHash;
  }

  async function createToken() {
    try {
      if (!wallet.publicKey) {
        alert("Connect wallet first");
        return;
      }

      if (!file) {
        alert("Upload image first");
        return;
      }

      const imageCID = await uploadImage(file);

      const metadataCID = await uploadMetadata(imageCID);

      const metadataURI = `https://gateway.pinata.cloud/ipfs/${metadataCID}`;

      console.log("Metadata URI:", metadataURI);

      const mintKeypair = Keypair.generate();

      const metadata = {
        mint: mintKeypair.publicKey,
        name,
        symbol,
        uri: metadataURI,
        additionalMetadata: [],
      };

      const mintLen = getMintLen([ExtensionType.MetadataPointer]);
      const metadataLen =
        TYPE_SIZE + LENGTH_SIZE + pack(metadata).length;

      const lamports =
        await connection.getMinimumBalanceForRentExemption(
          mintLen + metadataLen
        );

      const transaction = new Transaction().add(
        SystemProgram.createAccount({
          fromPubkey: wallet.publicKey,
          newAccountPubkey: mintKeypair.publicKey,
          space: mintLen,
          lamports,
          programId: TOKEN_2022_PROGRAM_ID,
        }),
        createInitializeMetadataPointerInstruction(
          mintKeypair.publicKey,
          wallet.publicKey,
          mintKeypair.publicKey,
          TOKEN_2022_PROGRAM_ID
        ),
        createInitializeMintInstruction(
          mintKeypair.publicKey,
          9,
          wallet.publicKey,
          null,
          TOKEN_2022_PROGRAM_ID
        ),
        createInitializeInstruction({
          programId: TOKEN_2022_PROGRAM_ID,
          mint: mintKeypair.publicKey,
          metadata: mintKeypair.publicKey,
          name,
          symbol,
          uri: metadataURI,
          mintAuthority: wallet.publicKey,
          updateAuthority: wallet.publicKey,
        })
      );

      transaction.feePayer = wallet.publicKey;
      transaction.recentBlockhash =
        (await connection.getLatestBlockhash()).blockhash;

      transaction.partialSign(mintKeypair);

      await wallet.sendTransaction(transaction, connection);

      const associatedToken = getAssociatedTokenAddressSync(
        mintKeypair.publicKey,
        wallet.publicKey,
        false,
        TOKEN_2022_PROGRAM_ID
      );

      const transaction2 = new Transaction().add(
        createAssociatedTokenAccountInstruction(
          wallet.publicKey,
          associatedToken,
          wallet.publicKey,
          mintKeypair.publicKey,
          TOKEN_2022_PROGRAM_ID
        )
      );

      await wallet.sendTransaction(transaction2, connection);

      
      const transaction3 = new Transaction().add(
        createMintToInstruction(
          mintKeypair.publicKey,
          associatedToken,
          wallet.publicKey,
          Number(supply) * 10 ** 9,
          [],
          TOKEN_2022_PROGRAM_ID
        )
      );

      await wallet.sendTransaction(transaction3, connection);

      alert("Token Created Successfully");
    } catch (err) {
      console.error(err);
      alert("Error creating token");
    }
  }

  return (
  <div className="container">
    <div className="card">
      <h1 className="title">Solana Token Launchpad</h1>

      <input
        className="input"
        type="text"
        placeholder="Token Name"
        onChange={(e) => setName(e.target.value)}
      />

      <input
        className="input"
        type="text"
        placeholder="Symbol"
        onChange={(e) => setSymbol(e.target.value)}
      />

      <input
        className="input fileInput"
        type="file"
        onChange={(e) => setFile(e.target.files[0])}
      />

      <input
        className="input"
        type="number"
        placeholder="Initial Supply"
        onChange={(e) => setSupply(e.target.value)}
      />

      <button className="btn" onClick={createToken}>
        Create Token
      </button>
    </div>
  </div>
 );
}